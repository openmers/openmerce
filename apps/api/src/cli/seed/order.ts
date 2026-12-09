import {
  addLine,
  type Ctx,
  calculate,
  createCart,
  createFulfillment,
  createReservation,
  getOrder,
  listFulfillments,
  listOrders,
  loadCartData,
  loadShippingMethods,
  loadTaxConfig,
  markDelivered,
  markShipped,
  settle,
  updateCart,
  upsertCheckoutCustomer,
} from "@openmers/core"
import { SEED } from "./constants"

const HOLD_MS = 60 * 60 * 1000

/** One guest order, paid through the seeded bank transfer and delivered; skipped when it exists. */
export async function ensureOrder(
  ctx: Ctx,
  variantPublicId: string,
  bankMethodId: number,
  log: (line: string) => void,
): Promise<void> {
  const { platform, channel, now } = ctx
  const customer = await upsertCheckoutCustomer(
    { platform, now, requestId: ctx.requestId },
    { email: SEED.guestEmail, channelId: channel.id, locale: channel.defaultLang },
  )
  const [existing] = (
    await listOrders(platform, { channelId: channel.id, customerId: customer.customerId, limit: 1 })
  ).items
  if (existing) {
    await ensureDelivered(ctx, existing.publicId, log)
    return
  }

  const cartPublicId = await createCart(
    { platform, now },
    { channelId: channel.id, currency: channel.defaultCurrency },
  )
  const { version } = await addLine(
    { platform, now },
    { cartPublicId, variantPublicId, quantity: 1 },
  )
  const shippingMethods = await loadShippingMethods(platform)
  const shipping = shippingMethods.find((method) => method.publicId === SEED.shippingPublicId)
  if (!shipping) throw new Error("seeded shipping method missing")
  await updateCart(
    { platform, now },
    { cartPublicId, version, patch: { shippingMethodId: shipping.id } },
  )

  const data = await loadCartData(platform, {
    cartPublicId,
    lang: ctx.lang,
    promotions: [],
  })
  if (!data) throw new Error("seeded cart missing after add")
  const totals = calculate(data, {
    channel: {
      id: channel.id,
      defaultTaxZoneId: channel.defaultTaxZoneId,
      pricesIncludeTax: channel.pricesIncludeTax,
    },
    promotions: [],
    shippingMethods,
    tax: await loadTaxConfig(platform),
    now,
  })
  const reservation = await createReservation(
    { platform, now },
    {
      data: {
        ...data,
        cart: { ...data.cart, customerId: customer.customerId, email: SEED.guestEmail },
      },
      totals,
      paymentMethodId: bankMethodId,
      expiresAt: now + HOLD_MS,
      source: "admin",
    },
  )
  const settled = await settle(
    { platform, now },
    {
      reservationPublicId: reservation.publicId,
      customerId: customer.customerId,
      payment: {
        amount: totals.gross,
        currency: totals.currency,
        reference: null,
        state: "settled",
      },
    },
  )
  log(`created paid order ${settled.number}`)
  await ensureDelivered(ctx, settled.orderPublicId, log)
}

/** Converges an existing seed order to one non-cancelled, delivered fulfillment. */
async function ensureDelivered(
  ctx: Ctx,
  orderPublicId: string,
  log: (line: string) => void,
): Promise<void> {
  const { platform, channel, now } = ctx
  const fulfillmentCtx = {
    platform,
    now,
    actor: ctx.actor,
    requestId: ctx.requestId,
    channelId: channel.id,
  }
  let fulfillments = await listFulfillments(platform, {
    orderPublicId,
    channelId: channel.id,
  })
  if (!fulfillments.some((fulfillment) => fulfillment.state !== "cancelled")) {
    const order = await getOrder(platform, { orderPublicId, channelId: channel.id })
    if (!order) throw new Error(`seeded order missing: ${orderPublicId}`)
    await createFulfillment(fulfillmentCtx, {
      orderPublicId,
      carrier: "Seed",
      lines: order.lines.map((line) => ({
        orderLinePublicId: line.publicId,
        quantity: line.quantity,
      })),
    })
    log(`created fulfillment for ${orderPublicId}`)
    fulfillments = await listFulfillments(platform, { orderPublicId, channelId: channel.id })
  }
  for (const fulfillment of fulfillments) {
    if (fulfillment.state === "cancelled" || fulfillment.state === "delivered") continue
    if (fulfillment.state === "pending") {
      await markShipped(fulfillmentCtx, {
        fulfillmentPublicId: fulfillment.publicId,
        carrier: "Seed",
        trackingNumber: "SEED-TRACKING",
      })
    }
    await markDelivered(fulfillmentCtx, { fulfillmentPublicId: fulfillment.publicId })
    log(`delivered fulfillment ${fulfillment.publicId}`)
  }
}
