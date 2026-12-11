import { sql } from "drizzle-orm"
import { affected, type Platform, sqlStatement } from "../../platform"
import { inChannel } from "../media/delete/deleteMedia"
import { DigitalError } from "./entitlements"

type AssetCtx = {
  platform: Pick<Platform, "atomic" | "batch">
  now: number
  channel: { id: number }
}

/** Admin/agent view of a variant's file; no storage key or link ever leaves the API. */
export type DigitalAssetView = {
  mediaId: string
  label: string | null
  version: number
  mime: string | null
  bytes: number | null
  createdAt: number
}

const variant = (publicId: string) =>
  sql`(SELECT "id" FROM "product_variants" WHERE "public_id" = ${publicId} AND "deleted_at" IS NULL)`

/** Files of one variant, newest version first. The record access check is the caller's. */
export async function listDigitalAssets(
  ctx: AssetCtx,
  input: { variantId: string },
): Promise<DigitalAssetView[]> {
  const [rows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT m."public_id", a."label", a."version", m."mime", m."bytes",
        a."created_at"
      FROM "digital_assets" a JOIN "media" m ON m."id" = a."media_id"
      WHERE a."variant_id" = ${variant(input.variantId)}
      ORDER BY a."version" DESC, a."id" DESC`),
  ])
  return rows.map((r) => ({
    mediaId: String(r.public_id),
    label: r.label == null ? null : String(r.label),
    version: Number(r.version),
    mime: r.mime == null ? null : String(r.mime),
    bytes: r.bytes == null ? null : Number(r.bytes),
    createdAt: Number(r.created_at),
  }))
}

/**
 * Attaches a ready private library file of the caller's channel as the variant's next version; new
 * entitlements get it. Public media is refused, so a download can never be a public URL.
 */
export async function attachDigitalAsset(
  ctx: AssetCtx,
  input: { variantId: string; mediaId: string; label: string },
): Promise<{ version: number }> {
  const v = variant(input.variantId)
  const result = await ctx.platform.atomic([
    sqlStatement(sql`INSERT INTO "digital_assets" ("variant_id", "media_id", "version", "label",
        "created_at")
      SELECT ${v}, "media"."id",
        coalesce((SELECT max("version") FROM "digital_assets" WHERE "variant_id" = ${v}), 0) + 1,
        ${input.label}, ${ctx.now}
      FROM "media" WHERE "public_id" = ${input.mediaId} AND "bucket" = 'private'
        AND "status" = 'ready' AND "owner_kind" IS NULL AND ${inChannel(ctx.channel.id)}
        AND ${v} IS NOT NULL`),
  ])
  if (!affected(result, 0)) {
    throw new DigitalError("NOT_FOUND", "variant or ready private file not found")
  }
  const [rows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT max("version") AS "version" FROM "digital_assets"
      WHERE "variant_id" = ${v}`),
  ])
  return { version: Number(rows[0]?.version) }
}

/**
 * Detaches every version of the file from the variant. Entitlements already granted keep their file
 * (they point at the media row), and the file stays in the private library.
 */
export async function removeDigitalAsset(
  ctx: AssetCtx,
  input: { variantId: string; mediaId: string },
): Promise<void> {
  const result = await ctx.platform.atomic([
    sqlStatement(sql`DELETE FROM "digital_assets" WHERE "variant_id" = ${variant(input.variantId)}
      AND "media_id" = (SELECT "id" FROM "media" WHERE "public_id" = ${input.mediaId})`),
  ])
  if (!affected(result, 0)) throw new DigitalError("NOT_FOUND", "file not attached to variant")
}
