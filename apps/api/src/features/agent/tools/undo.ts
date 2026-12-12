import type { Invoke } from "./invoke"

type Json = Record<string, unknown>

/** What is needed to reverse one successful write call (§5); `null` on a record = not undoable. */
export type UndoRecord =
  | { kind: "product.create"; publicId: string; versionAfter: number }
  | {
      kind: "product.update"
      publicId: string
      versionAfter: number
      before: { patch: Json; translations?: unknown[] }
    }
  | { kind: "variant.create"; productPublicId: string; publicId: string }
  | {
      kind: "variant.update"
      productPublicId: string
      publicId: string
      versionAfter: number
      before: Json
    }

const productGet = ["admin", "products", "get"] as const

async function readProduct(invoke: Invoke, publicId: string): Promise<Json | null> {
  try {
    return (await invoke(productGet, { publicId })) as Json
  } catch {
    return null
  }
}

/**
 * The product state an update needs before it runs; read through the same `invoke` so a caller without
 * `products:read` simply gets no undo record instead of a failed write.
 */
export async function readBefore(
  name: string,
  invoke: Invoke,
  input: unknown,
): Promise<Json | null> {
  const args = (input ?? {}) as Json
  if (name === "products_update") {
    return typeof args.publicId === "string" ? readProduct(invoke, args.publicId) : null
  }
  if (name === "products_variants_update" && typeof args.productPublicId === "string") {
    return readProduct(invoke, args.productPublicId)
  }
  return null
}

function patchedFields(before: Json, patch: Json): Json {
  const restored: Json = {}
  for (const field of Object.keys(patch)) restored[field] = before[field]
  return restored
}

/** Builds the undo payload after a write; only fields the call actually patched are stored. */
export function captureUndo(
  name: string,
  input: unknown,
  before: Json | null,
  result: unknown,
): UndoRecord | null {
  const args = (input ?? {}) as Json
  const out = (result ?? {}) as Json
  const publicId = typeof out.publicId === "string" ? out.publicId : null
  if (!publicId) return null
  if (name === "products_create" || name === "products_duplicate") {
    return { kind: "product.create", publicId, versionAfter: Number(out.version) }
  }
  if (name === "products_update") {
    if (!before) return null
    const patch = (args.patch ?? {}) as Json
    const translations = Array.isArray(args.translations) ? args.translations : undefined
    return {
      kind: "product.update",
      publicId,
      versionAfter: Number(out.version),
      before: {
        patch: patchedFields(before, patch),
        ...(translations ? { translations: (before.translations ?? []) as unknown[] } : {}),
      },
    }
  }
  if (name === "products_variants_create" && typeof args.productPublicId === "string") {
    return { kind: "variant.create", productPublicId: args.productPublicId, publicId }
  }
  if (name === "products_variants_update" && typeof args.productPublicId === "string") {
    if (!before) return null
    const variants = Array.isArray(before.variants) ? (before.variants as Json[]) : []
    const variant = variants.find((v) => v.publicId === args.publicId)
    if (!variant) return null
    return {
      kind: "variant.update",
      productPublicId: args.productPublicId,
      publicId,
      versionAfter: Number(out.version),
      before: patchedFields(variant, (args.patch ?? {}) as Json),
    }
  }
  return null
}
