// `cart.reminder` consumer (15-bildirimler §6): the abandoned-cart job marked a cart and enqueued
// this event once. Everything is re-checked at send time; a cart that was emptied, ordered, deleted,
// or whose owner withdrew marketing consent or lost a deliverable e-mail succeeds silently.
import { sql } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import { sqlStatement } from "../../../platform"
import { type CartReminderData, toNotificationLang } from "../types"
import { buildNotifyStatements, customerName } from "./shared"

/** Storefront cart page; it sends a signed-out visitor through sign-in, where carts merge. */
export const CART_REMINDER_PATH = "/cart"

export const cartReminderHandler: JobHandler = async (job, ctx) => {
  const cartPublicId = job.payload.cart
  if (typeof cartPublicId !== "string" || cartPublicId.length === 0) return
  const p = ctx.platform

  const [cartRows = [], lineRows = []] = await p.batch([
    sqlStatement(sql`SELECT c."channel_id", cu."email", cu."first_name", cu."last_name",
        coalesce(cu."locale", ch."default_lang") AS lang,
        (SELECT d."domain" FROM "channel_domains" d
          WHERE d."channel_id" = c."channel_id" AND d."is_primary" = 1 LIMIT 1) AS domain
      FROM "carts" c JOIN "customers" cu ON cu."id" = c."customer_id"
      JOIN "channels" ch ON ch."id" = c."channel_id"
      WHERE c."public_id" = ${cartPublicId} AND c."status" = 'active'
        AND NOT EXISTS (SELECT 1 FROM "checkout_reservations" r WHERE r."cart_id" = c."id")
        AND cu."user_id" IS NOT NULL AND cu."state" = 'active' AND trim(cu."email") <> ''
        AND cu."email_bounced_at" IS NULL AND cu."deletion_requested_at" IS NULL
        AND EXISTS (SELECT 1 FROM "customer_consent_state" s WHERE s."customer_id" = cu."id"
          AND s."channel" = 'email' AND s."purpose" = 'marketing' AND s."status" = 'granted')`),
    sqlStatement(sql`SELECT l."quantity",
        coalesce((SELECT t."name" FROM "product_translations" t
          WHERE t."product_id" = v."product_id" AND t."channel_id" IS NULL
          ORDER BY t."lang" = coalesce(cu."locale", ch."default_lang") DESC, t."id" LIMIT 1),
          v."sku") AS name
      FROM "cart_lines" l JOIN "carts" c ON c."id" = l."cart_id"
      JOIN "product_variants" v ON v."id" = l."variant_id"
      JOIN "channels" ch ON ch."id" = c."channel_id"
      LEFT JOIN "customers" cu ON cu."id" = c."customer_id"
      WHERE c."public_id" = ${cartPublicId} ORDER BY l."id"`),
  ])
  const cart = cartRows[0]
  if (!cart || lineRows.length === 0) return

  const email = String(cart.email).trim()
  const data: CartReminderData = {
    customerName: customerName({
      email,
      firstName: cart.first_name == null ? null : String(cart.first_name),
      lastName: cart.last_name == null ? null : String(cart.last_name),
    }),
    lines: lineRows.map((r) => ({ name: String(r.name), quantity: Number(r.quantity) })),
    ...(cart.domain
      ? { url: new URL(CART_REMINDER_PATH, `https://${cart.domain}`).toString() }
      : {}),
  }

  const statements = await buildNotifyStatements(p, {
    now: ctx.now,
    sourcePublicId: job.publicId,
    type: "cart_reminder",
    salesChannelId: Number(cart.channel_id),
    lang: toNotificationLang(cart.lang),
    recipient: email,
    data,
  })
  if (statements.length > 0) await p.atomic(statements)
}
