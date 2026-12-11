import { contract, RpcError } from "@openmers/contract"
import { addLine, parseAddress, removeLine, updateCart, updateLine } from "@openmers/core"
import { Hono } from "hono"
import { type RpcEnv, shopContext } from "../../rpc/context"
import { shopInput, shopOutput } from "../../rpc/shopRoute"
import { currentCart, type LoadedCart, loadCart } from "./current"
import { cartView } from "./view"

type Context = Parameters<typeof currentCart>[0]

const shape = contract.shop.cart
const viewOut = shopOutput(shape.get)

/** Runs a write against the caller's cart, then returns the recalculated view. */
async function mutate(
  context: Context,
  write: (cart: LoadedCart) => Promise<unknown>,
  create = false,
) {
  const cart = await currentCart(context, { create })
  if (!cart) throw new RpcError("NOT_FOUND", { message: "no cart" })
  await write(cart)
  const reloaded = await loadCart(context, cart.data.cart.publicId)
  return viewOut(await cartView(context, reloaded, context.ctx.channel.id))
}

/**
 * Shop cart (`/rpc/shop/cart/*`): every write returns the recalculated view. Coupons must belong to a
 * live channel promotion (stored upper-case, once); a shipping method must be linked to the channel
 * (zone eligibility is decided by `calculate`); addresses follow the address book's country rules.
 */
export const cartRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  .post("/get", async (c) => {
    const context = c.var.rpc
    const view = await cartView(context, await currentCart(context), context.ctx.channel.id)
    return c.json(viewOut(view), 200)
  })
  .post("/addLine", shopInput(shape.addLine), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const view = await mutate(
      context,
      (cart) =>
        addLine(context.ctx, {
          cartPublicId: cart.data.cart.publicId,
          variantPublicId: input.variant,
          quantity: input.quantity,
          personalization: input.personalization,
          version: input.version,
        }),
      true,
    )
    return c.json(view, 200)
  })
  .post("/updateLine", shopInput(shape.updateLine), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const view = await mutate(context, (cart) =>
      updateLine(context.ctx, {
        cartPublicId: cart.data.cart.publicId,
        variantPublicId: input.variant,
        lineKey: input.lineKey,
        quantity: input.quantity,
        version: input.version,
      }),
    )
    return c.json(view, 200)
  })
  .post("/removeLine", shopInput(shape.removeLine), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const view = await mutate(context, (cart) =>
      removeLine(context.ctx, {
        cartPublicId: cart.data.cart.publicId,
        variantPublicId: input.variant,
        lineKey: input.lineKey,
        version: input.version,
      }),
    )
    return c.json(view, 200)
  })
  .post("/applyCoupon", shopInput(shape.applyCoupon), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const view = await mutate(context, async (cart) => {
      const code = input.code.toUpperCase()
      const known = cart.config.promotions
        .get(context.ctx.channel.id)
        ?.some((p) => p.couponCode?.toUpperCase() === code)
      if (!known) throw new RpcError("INVALID_INPUT", { message: "unknown coupon" })
      const codes = cart.data.cart.couponCodes.filter((x) => x.toUpperCase() !== code)
      return updateCart(context.ctx, {
        cartPublicId: cart.data.cart.publicId,
        version: input.version ?? cart.data.cart.version,
        patch: { couponCodes: [...codes, code] },
      })
    })
    return c.json(view, 200)
  })
  .post("/removeCoupon", shopInput(shape.removeCoupon), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const view = await mutate(context, (cart) =>
      updateCart(context.ctx, {
        cartPublicId: cart.data.cart.publicId,
        version: input.version ?? cart.data.cart.version,
        patch: {
          couponCodes: cart.data.cart.couponCodes.filter(
            (x) => x.toUpperCase() !== input.code.toUpperCase(),
          ),
        },
      }),
    )
    return c.json(view, 200)
  })
  .post("/setShippingMethod", shopInput(shape.setShippingMethod), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const view = await mutate(context, async (cart) => {
      const method =
        input.method === null
          ? null
          : cart.config.shippingMethods.find(
              (m) => m.publicId === input.method && m.channelIds.includes(context.ctx.channel.id),
            )
      if (method === undefined) throw new RpcError("INVALID_INPUT", { message: "unknown method" })
      return updateCart(context.ctx, {
        cartPublicId: cart.data.cart.publicId,
        version: input.version ?? cart.data.cart.version,
        patch: { shippingMethodId: method?.id ?? null },
      })
    })
    return c.json(view, 200)
  })
  .post("/setAddress", shopInput(shape.setAddress), async (c) => {
    const context = c.var.rpc
    const input = c.req.valid("json")
    const view = await mutate(context, async (cart) => {
      const shipping = parseAddress(input.shipping)
      const billing = input.billing ? parseAddress(input.billing) : null
      return updateCart(context.ctx, {
        cartPublicId: cart.data.cart.publicId,
        version: input.version ?? cart.data.cart.version,
        patch: {
          shippingAddress: shipping,
          billingAddress: billing,
          ...(input.email ? { email: input.email } : {}),
        },
      })
    })
    return c.json(view, 200)
  })
