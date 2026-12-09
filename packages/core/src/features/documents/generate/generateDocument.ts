import { documents, orders } from "@openmers/db"
import { and, desc, eq } from "drizzle-orm"
import type { Ctx } from "../../../ctx"
import type { Platform } from "../../../platform"
import { hashToken } from "../../ids"
import { buildDocument } from "../buildDocument"
import type { DocumentInput, DocumentKind } from "../types"

/** Object namespace from the storage port; the order public id keeps one order's objects together. */
const KEY_PREFIX = "private/documents"

/** Give up after a few unique-conflict retries; a livelock is not a valid outcome. */
const MAX_ATTEMPTS = 3

export type GeneratedDocument = {
  html: string
  filename: string
  version: number
}

type LatestVersion = { version: number; contentHash: string }

async function orderIdOf(p: Pick<Platform, "db">, publicId: string): Promise<number> {
  const [row] = await p.db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.publicId, publicId))
    .limit(1)
  if (!row) throw new Error("DOCUMENT_ORDER_NOT_FOUND")
  return row.id
}

async function latestVersion(
  p: Pick<Platform, "db">,
  orderId: number,
  kind: DocumentKind,
): Promise<LatestVersion | null> {
  const [row] = await p.db
    .select({ version: documents.version, contentHash: documents.contentHash })
    .from(documents)
    .where(and(eq(documents.orderId, orderId), eq(documents.kind, kind)))
    .orderBy(desc(documents.version))
    .limit(1)
  return row ?? null
}

function objectKey(orderPublicId: string, kind: DocumentKind, hash: string): string {
  return `${KEY_PREFIX}/${orderPublicId}/${kind}-${hash}.html`
}

/** The unique `(order_id, kind, version)` index is the only expected conflict on this insert. */
function isVersionConflict(error: unknown): boolean {
  return error instanceof Error && /UNIQUE/i.test(error.message) && /documents/i.test(error.message)
}

/**
 * Storage is written first and the row second. Identical content is a no-op; changed content adds
 * version `latest + 1`. Two concurrent calls for the same content write the same object key and one
 * wins the unique index, so the loser re-reads instead of failing or duplicating. Old rows and
 * objects are never deleted.
 */
export async function generateDocument(
  ctx: Pick<Ctx, "platform" | "now">,
  input: DocumentInput,
): Promise<GeneratedDocument> {
  const p = ctx.platform
  const { html, filename } = buildDocument(input)
  const contentHash = await hashToken(html)
  const orderId = await orderIdOf(p, input.order.publicId)
  const r2Key = objectKey(input.order.publicId, input.kind, contentHash)
  let objectWritten = false

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const latest = await latestVersion(p, orderId, input.kind)
    if (latest?.contentHash === contentHash) return { html, filename, version: latest.version }
    const version = (latest?.version ?? 0) + 1
    if (!objectWritten) {
      await p.storage.put(r2Key, html, { contentType: "text/html;charset=utf-8" })
      objectWritten = true
    }
    try {
      await p.atomic([
        p.db
          .insert(documents)
          .values({
            orderId,
            kind: input.kind,
            version,
            contentHash,
            r2Key,
            createdAt: ctx.now,
          })
          .toSQL(),
      ])
      return { html, filename, version }
    } catch (error) {
      if (!isVersionConflict(error)) throw error
    }
  }
  throw new Error("DOCUMENT_VERSION_CONFLICT")
}
