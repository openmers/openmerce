// `back_in_stock.available` consumer: the back-in-stock job marked a subscription and enqueued this
// event once. A subscription that was erased or re-armed (subscribed again, so out of stock again)
// succeeds silently. Guests are mailed too: the unsubscribe signer only needs the address.
import { sql } from "drizzle-orm"
import type { JobHandler } from "../../../jobs/types"
import { sqlStatement } from "../../../platform"
import { type BackInStockData, toNotificationLang } from "../types"
import { buildNotifyStatements } from "./shared"

/** Storefront product path; a non-default-language channel redirects it to its localized path. */
export const BACK_IN_STOCK_PRODUCT_PATH = "/products/"

export const backInStockHandler: JobHandler = async (job, ctx) => {
  const id = job.payload.subscription
  if (typeof id !== "number" || !Number.isInteger(id)) return
  const p = ctx.platform

  const [rows = []] = await p.batch([
    sqlStatement(sql`SELECT b."channel_id", b."email", b."locale",
        coalesce((SELECT t."name" FROM "product_translations" t
          WHERE t."product_id" = v."product_id" AND t."channel_id" IS NULL
          ORDER BY lower(t."lang") = lower(b."locale") DESC, t."id" LIMIT 1), v."sku") AS name,
        (SELECT t."slug" FROM "product_translations" t
          WHERE t."product_id" = v."product_id" AND t."channel_id" IS NULL
          ORDER BY lower(t."lang") = lower(ch."default_lang") DESC, t."id" LIMIT 1) AS slug,
        (SELECT d."domain" FROM "channel_domains" d
          WHERE d."channel_id" = b."channel_id" AND d."is_primary" = 1 LIMIT 1) AS domain
      FROM "bia_back_in_stock_subscriptions" b
      JOIN "product_variants" v ON v."id" = b."variant_id"
      JOIN "channels" ch ON ch."id" = b."channel_id"
      WHERE b."id" = ${id} AND b."notified_at" IS NOT NULL`),
  ])
  const row = rows[0]
  if (!row) return

  const data: BackInStockData = {
    productName: String(row.name),
    ...(row.domain && row.slug
      ? {
          url: new URL(
            `${BACK_IN_STOCK_PRODUCT_PATH}${encodeURIComponent(String(row.slug))}`,
            `https://${row.domain}`,
          ).toString(),
        }
      : {}),
  }

  const statements = await buildNotifyStatements(p, {
    now: ctx.now,
    sourcePublicId: job.publicId,
    type: "back_in_stock",
    salesChannelId: Number(row.channel_id),
    lang: toNotificationLang(row.locale),
    recipient: String(row.email),
    data,
  })
  if (statements.length > 0) await p.atomic(statements)
}
