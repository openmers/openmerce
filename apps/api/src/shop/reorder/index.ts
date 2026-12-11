import { contract, RpcError } from "@openmers/contract"
import { addLine, CartError, sqlStatement } from "@openmers/core"
import { sql } from "drizzle-orm"
import { Hono } from "hono"
import { type RpcEnv, shopContext } from "../../rpc/context"
import { shopInput, shopOutput } from "../../rpc/shopRoute"
import { requireCustomer } from "../account/requireCustomer"
import { currentCart } from "../cart/current"

const shape = contract.shop.reorder
const applyOut = shopOutput(shape.apply)

type Context = Parameters<typeof currentCart>[0]

type ReorderLine = {
  name: string
  quantity: number
  variantPublicId: string
  personalization: unknown
  /** Variant and product still exist, the product is `active`, and the variant is sellable. */
  available: boolean
}

const json = (raw: unknown): unknown => (typeof raw === "string" ? JSON.parse(raw) : null)
const num = (raw: unknown): number => Number(raw)

/**
 * Reads the signed-in customer's own order lines with what re-adding needs: the current variant
 * public id, whether the variant/product is still sellable, and sellable stock in the channel's
 * locations. The customer and channel filters are part of both queries, so another customer's
 * order is `null` (404), never a partial read.
 */
async function loadReorderLines(
  context: Context,
  orderPublicId: string,
  customerId: number,
): Promise<ReorderLine[] | null> {
  const owner = sql`"orders"."public_id" = ${orderPublicId}
    AND "orders"."channel_id" = ${context.ctx.channel.id}
    AND "orders"."customer_id" = ${customerId}`
  const [orderRows = [], lineRows = [], stockRows = []] = await context.platform.batch([
    sqlStatement(sql`SELECT "id" FROM "orders" WHERE ${owner}`),
    sqlStatement(sql`SELECT l."name", l."quantity", l."personalization",
        v."id" AS "variant_id", v."public_id" AS "variant_public_id",
        v."deleted_at" AS "variant_deleted_at",
        v."track_inventory", p."deleted_at" AS "product_deleted_at", p."status"
      FROM "order_lines" l
      JOIN "orders" ON "orders"."id" = l."order_id"
      JOIN "product_variants" v ON v."id" = l."variant_id"
      JOIN "products" p ON p."id" = v."product_id"
      WHERE ${owner} ORDER BY l."id"`),
    sqlStatement(sql`SELECT s."variant_id",
        s."on_hand" - s."reserved" - s."safety" AS "sellable"
      FROM "stock_levels" s
      JOIN "channel_stock_locations" c
        ON c."location_id" = s."location_id" AND c."channel_id" = ${context.ctx.channel.id}
      WHERE s."variant_id" IN
        (SELECT l."variant_id" FROM "order_lines" l JOIN "orders"
          ON "orders"."id" = l."order_id" WHERE ${owner})`),
  ])
  if (!orderRows[0]) return null
  const sellable = new Map<number, number>()
  for (const row of stockRows) {
    const variantId = num(row.variant_id)
    sellable.set(variantId, Math.max(sellable.get(variantId) ?? 0, num(row.sellable)))
  }
  return lineRows.map((row) => {
    const quantity = num(row.quantity)
    const gone =
      row.variant_deleted_at !== null ||
      row.product_deleted_at !== null ||
      String(row.status) !== "active"
    const tracked = num(row.track_inventory) === 1
    const inStock = !tracked || (sellable.get(num(row.variant_id)) ?? 0) >= quantity
    return {
      name: String(row.name),
      quantity,
      variantPublicId: String(row.variant_public_id),
      personalization: json(row.personalization),
      available: !gone && inStock && quantity >= 1 && quantity <= 9999,
    }
  })
}

const SKIPPED_CART_CODES = new Set([
  "NOT_FOUND",
  "INVALID_INPUT",
  "PERSONALIZATION_INVALID",
  "PERSONALIZATION_NOT_ALLOWED",
])

/**
 * Buy again (`/rpc/shop/reorder/*`): adds the customer's own past order lines to the current cart.
 * Every add goes through the normal cart rules, so current prices and stock apply and no old price
 * is copied. Lines that cannot be re-added are reported by name instead of failing the request.
 */
export const reorderRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  .post("/apply", shopInput(shape.apply), async (c) => {
    const context = c.var.rpc
    const customer = requireCustomer(context)
    const { orderId } = c.req.valid("json")
    const lines = await loadReorderLines(context, orderId, customer.id)
    if (!lines) throw new RpcError("NOT_FOUND")
    const cart = await currentCart(context, { create: true })
    if (!cart) throw new RpcError("NOT_FOUND", { message: "no cart" })

    let added = 0
    const skipped: string[] = []
    for (const line of lines) {
      if (!line.available) {
        skipped.push(line.name)
        continue
      }
      try {
        await addLine(context.ctx, {
          cartPublicId: cart.data.cart.publicId,
          variantPublicId: line.variantPublicId,
          quantity: line.quantity,
          personalization: line.personalization ?? undefined,
        })
        added += 1
      } catch (error) {
        if (error instanceof CartError && SKIPPED_CART_CODES.has(error.code)) {
          skipped.push(line.name)
          continue
        }
        throw error
      }
    }
    return c.json(applyOut({ added, skipped }), 200)
  })
