import {
  type CatalogCtx,
  CatalogError,
  type CatalogErrorCode,
  type CreateProductInput,
} from "../products/types"
import { findBySku, planUpdate } from "./planUpdate"
import { UPSERT_MAX_ENTRIES } from "./upsertMany"

/** What an upsert would do without writing; `publicId`/`version` are unknown for a new product. */
export type ProductUpsertPreviewResult =
  | {
      index: number
      ok: true
      status: "created" | "updated" | "unchanged"
      publicId: string | null
      version: number | null
    }
  | { index: number; ok: false; code: CatalogErrorCode; message: string }

async function planOne(
  ctx: CatalogCtx,
  entry: CreateProductInput,
  mayUpdate?: (publicId: string) => Promise<boolean>,
): Promise<Omit<Extract<ProductUpsertPreviewResult, { ok: true }>, "index" | "ok">> {
  const sku = entry.variants[0]?.sku.trim()
  if (!sku) throw new CatalogError("INVALID_INPUT", "at least one variant and an SKU are required")

  const row = await findBySku(ctx, sku)
  if (!row) return { status: "created", publicId: null, version: null }
  if (mayUpdate && !(await mayUpdate(row.publicId))) {
    throw new CatalogError("NOT_FOUND", "product not found")
  }

  const { unchanged } = await planUpdate(ctx, row, entry)
  return {
    status: unchanged ? "unchanged" : "updated",
    publicId: row.publicId,
    version: row.version,
  }
}

/**
 * Read-only counterpart of `upsertMany`: resolves the natural key and computes the same
 * created/updated/unchanged decision, but never calls `createProduct` or `updateProduct`. The plan can
 * still differ from the write for data the write validates later (for example a missing tax category).
 */
export async function previewUpsertMany(
  ctx: CatalogCtx,
  entries: readonly CreateProductInput[],
  mayUpdate?: (publicId: string) => Promise<boolean>,
): Promise<ProductUpsertPreviewResult[]> {
  if (entries.length === 0 || entries.length > UPSERT_MAX_ENTRIES) {
    throw new CatalogError(
      "INVALID_INPUT",
      `entry count must be between 1 and ${UPSERT_MAX_ENTRIES}`,
    )
  }
  const results: ProductUpsertPreviewResult[] = []
  for (const [index, entry] of entries.entries()) {
    try {
      results.push({ index, ok: true, ...(await planOne(ctx, entry, mayUpdate)) })
    } catch (error) {
      if (!(error instanceof CatalogError)) throw error
      results.push({ index, ok: false, code: error.code, message: error.message })
    }
  }
  return results
}
