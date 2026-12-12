import { contract, RpcError } from "@openmers/contract"
import { addLine, CartError, getGuestOrder, sqlStatement } from "@openmers/core"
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

/** An image personalization stores a `med_…` upload id that belongs to the cart it was placed from. */
function needsImage(personalization: unknown): boolean {
  return (
    personalization !== null &&
    typeof personalization === "object" &&
    Object.values(personalization).some(
      (value) => typeof value === "string" && value.startsWith("med_"),
    )
  )
}

/**
 * Reads the order lines with what re-adding needs: the current variant public id, whether the
 * variant/product is still sellable, and sellable stock in the channel's locations. The channel
 * filter is always part of both queries; a customer filter makes another customer's order `null`
 * (404), while a guest token is resolved to its own order before this runs.
 */
async function loadReorderLines(
  context: Context,
  orderPublicId: string,
  customerId: number | undefined,
): Promise<ReorderLine[] | null> {
  const customer =
    customerId === undefined ? sql`` : sql` AND "orders"."customer_id" = ${customerId}`
  const owner = sql`"orders"."public_id" = ${orderPublicId}
    AND "orders"."channel_id" = ${context.ctx.channel.id}${customer}`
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
    const variantId = num(row.variant_id)
    const remaining = sellable.get(variantId) ?? 0
    const inStock = !tracked || remaining >= quantity
    const personalization = json(row.personalization)
    // An image field needs a fresh upload owned by the current cart, so that line is skipped.
    const available =
      !gone && inStock && !needsImage(personalization) && quantity >= 1 && quantity <= 9999
    // Lines of the same variant share its stock, so a later line only gets what is left.
    if (available && tracked) sellable.set(variantId, remaining - quantity)
    return {
      name: String(row.name),
      quantity,
      variantPublicId: String(row.variant_public_id),
      personalization,
      available,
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
 * Buy again (`/rpc/shop/reorder/*`): adds the caller's past order lines to the current cart. The
 * signed-in customer names their own order id; a guest sends the order's `otk_…` token. Every add
 * goes through the normal cart rules, so current prices and stock apply and no old price is
 * copied. Lines that cannot be re-added are reported by name instead of failing the request.
 */
export const reorderRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  .post("/apply", shopInput(shape.apply), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    let orderId: string
    let customerId: number | undefined
    if ("token" in input) {
      const order = await getGuestOrder(context.platform, {
        token: input.token,
        channelId: context.ctx.channel.id,
      })
      if (!order) throw new RpcError("NOT_FOUND")
      orderId = order.publicId
    } else {
      customerId = requireCustomer(context).id
      orderId = input.orderId
    }
    const lines = await loadReorderLines(context, orderId, customerId)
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
