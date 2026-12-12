import { type SQL, sql } from "drizzle-orm"
import { DomainError, registerDomainStatus } from "../../errors"
import { type Platform, sqlStatement } from "../../platform"
import { generateToken, hashToken, insertWithPublicId } from "../ids"
import { LINK_TTL_SECONDS } from "../media/types"

export const ENTITLEMENT_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const ENTITLEMENT_DOWNLOAD_LIMIT = 5

export type DigitalErrorCode = "NOT_FOUND" | "DOWNLOAD_UNAVAILABLE"

const DIGITAL_STATUS = {
  NOT_FOUND: 404,
  DOWNLOAD_UNAVAILABLE: 409,
} as const satisfies Record<DigitalErrorCode, number>
registerDomainStatus(DIGITAL_STATUS)

export class DigitalError extends DomainError<DigitalErrorCode> {
  constructor(
    readonly code: DigitalErrorCode,
    message: string,
  ) {
    super(message, DIGITAL_STATUS[code])
  }
}

type DigitalCtx = { platform: Pick<Platform, "atomic" | "batch">; now: number }

/** Order reference the caller has already resolved through the shop ownership rules. */
export type DigitalOrderRef = { orderPublicId: string; channelId: number }

/** Customer: any of their orders in the channel; guest: the one order its `otk_` token opened. */
export type DownloadOwnership =
  | { channelId: number; customerId: number }
  | { channelId: number; orderPublicId: string }

export type DownloadView = { publicId: string; label: string; remaining: number; expiresAt: number }

/** Admin/agent view; no token data. `revokedAt` is set once the entitlement is revoked. */
export type OrderEntitlementView = {
  publicId: string
  label: string
  downloads: number
  downloadLimit: number
  remaining: number
  expiresAt: number
  revokedAt: number | null
}

// Same "paid" set the fulfillment guard uses; a cancelled order never grants downloads.
const PAID = sql`o."state" <> 'cancelled' AND o."payment_status" IN ('paid', 'partially_refunded')`

/**
 * Lazily grants one download entitlement per paid digital order line, for the newest version of
 * the variant's digital asset. Idempotent: the insert re-checks the line, so a concurrent call adds
 * nothing. The token digest only satisfies the schema; the raw token is discarded.
 */
export async function ensureEntitlements(ctx: DigitalCtx, order: DigitalOrderRef): Promise<number> {
  const [rows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT l."id" AS "line_id", o."customer_id",
        (SELECT a."media_id" FROM "digital_assets" a WHERE a."variant_id" = l."variant_id"
          ORDER BY a."version" DESC, a."id" DESC LIMIT 1) AS "media_id"
      FROM "order_lines" l JOIN "orders" o ON o."id" = l."order_id"
      WHERE o."public_id" = ${order.orderPublicId} AND o."channel_id" = ${order.channelId}
        AND ${PAID} AND l."fulfillment_type" = 'digital'
        AND NOT EXISTS (SELECT 1 FROM "digital_entitlements" e WHERE e."order_line_id" = l."id")`),
  ])
  let created = 0
  for (const row of rows) {
    if (row.media_id == null) continue
    const tokenHash = await hashToken(generateToken("dlt_"))
    await insertWithPublicId(
      ctx.platform,
      (publicId) => [
        sqlStatement(sql`INSERT INTO "digital_entitlements" ("public_id", "order_line_id",
            "customer_id", "media_id", "token_hash", "expires_at", "download_limit", "downloads",
            "created_at", "updated_at")
          SELECT ${publicId}, ${row.line_id}, ${row.customer_id}, ${row.media_id}, ${tokenHash},
            ${ctx.now + ENTITLEMENT_TTL_MS}, ${ENTITLEMENT_DOWNLOAD_LIMIT}, 0, ${ctx.now}, ${ctx.now}
          WHERE NOT EXISTS (SELECT 1 FROM "digital_entitlements"
            WHERE "order_line_id" = ${row.line_id})`),
      ],
      { prefix: "ent_" },
    )
    created += 1
  }
  return created
}

/** Grants missing entitlements, then lists the live ones of the order (no ids beyond `ent_`). */
export async function listDownloads(
  ctx: DigitalCtx,
  order: DigitalOrderRef,
): Promise<DownloadView[]> {
  await ensureEntitlements(ctx, order)
  const [rows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT e."public_id", e."download_limit" - e."downloads" AS "remaining",
        e."expires_at",
        coalesce((SELECT a."label" FROM "digital_assets" a
          WHERE a."media_id" = e."media_id" AND a."variant_id" = l."variant_id"
          ORDER BY a."version" DESC LIMIT 1), l."name") AS "label"
      FROM "digital_entitlements" e
      JOIN "order_lines" l ON l."id" = e."order_line_id"
      JOIN "orders" o ON o."id" = l."order_id"
      WHERE o."public_id" = ${order.orderPublicId} AND o."channel_id" = ${order.channelId}
        AND e."revoked_at" IS NULL
      ORDER BY l."id"`),
  ])
  return rows.map((r) => ({
    publicId: String(r.public_id),
    label: String(r.label),
    remaining: Math.max(0, Number(r.remaining)),
    expiresAt: Number(r.expires_at),
  }))
}

/**
 * Admin/agent read of every entitlement of the order, including revoked and expired ones.
 * Read-only by design: unlike `listDownloads`, it never grants missing entitlements.
 */
export async function listOrderEntitlements(
  ctx: DigitalCtx,
  order: DigitalOrderRef,
): Promise<OrderEntitlementView[]> {
  const [rows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT e."public_id", e."downloads", e."download_limit", e."expires_at",
        e."revoked_at",
        coalesce((SELECT a."label" FROM "digital_assets" a
          WHERE a."media_id" = e."media_id" AND a."variant_id" = l."variant_id"
          ORDER BY a."version" DESC LIMIT 1), l."name") AS "label"
      FROM "digital_entitlements" e
      JOIN "order_lines" l ON l."id" = e."order_line_id"
      JOIN "orders" o ON o."id" = l."order_id"
      WHERE o."public_id" = ${order.orderPublicId} AND o."channel_id" = ${order.channelId}
      ORDER BY l."id"`),
  ])
  return rows.map((r) => {
    const downloadLimit = Number(r.download_limit)
    const downloads = Number(r.downloads)
    return {
      publicId: String(r.public_id),
      label: String(r.label),
      downloads,
      downloadLimit,
      remaining: Math.max(0, downloadLimit - downloads),
      expiresAt: Number(r.expires_at),
      revokedAt: r.revoked_at == null ? null : Number(r.revoked_at),
    }
  })
}

function owned(ownership: DownloadOwnership): SQL {
  const owner =
    "customerId" in ownership
      ? sql`o."customer_id" = ${ownership.customerId}`
      : sql`o."public_id" = ${ownership.orderPublicId}`
  return sql`"order_line_id" IN (SELECT l."id" FROM "order_lines" l
    JOIN "orders" o ON o."id" = l."order_id"
    WHERE o."channel_id" = ${ownership.channelId} AND ${owner} AND ${PAID})`
}

/**
 * Counts one download atomically (limit, revocation, expiry and a ready file are checked in the
 * same UPDATE) and returns a short-lived signed GET link to the file. The link is signed before
 * the count, so a failing key lookup or storage call never burns a download.
 */
export async function claimDownload(
  ctx: DigitalCtx & { platform: Pick<Platform, "storage"> },
  entitlementPublicId: string,
  ownership: DownloadOwnership,
): Promise<{ url: string }> {
  const [rows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT m."key" FROM "media" m JOIN "digital_entitlements" e
      ON e."media_id" = m."id" WHERE e."public_id" = ${entitlementPublicId}`),
  ])
  const key = rows[0]?.key
  if (typeof key !== "string") throw new DigitalError("NOT_FOUND", "download not found")
  // The URL is only returned after the ownership-checked UPDATE below succeeds.
  const url = await ctx.platform.storage.signedUrl(key, {
    method: "GET",
    expiresIn: LINK_TTL_SECONDS,
    now: ctx.now,
  })
  const [changed = 0] = await ctx.platform.atomic([
    sqlStatement(sql`UPDATE "digital_entitlements"
      SET "downloads" = "downloads" + 1, "updated_at" = ${ctx.now}
      WHERE "public_id" = ${entitlementPublicId} AND ${owned(ownership)}
        AND "downloads" < "download_limit" AND "revoked_at" IS NULL AND "expires_at" > ${ctx.now}
        AND EXISTS (SELECT 1 FROM "media" m WHERE m."id" = "media_id" AND m."status" = 'ready')`),
  ])
  if (changed === 0) {
    const [visible = []] = await ctx.platform.batch([
      sqlStatement(sql`SELECT 1 FROM "digital_entitlements"
        WHERE "public_id" = ${entitlementPublicId} AND ${owned(ownership)}`),
    ])
    if (visible.length === 0) throw new DigitalError("NOT_FOUND", "download not found")
    throw new DigitalError("DOWNLOAD_UNAVAILABLE", "download limit reached, expired or revoked")
  }
  return { url }
}
