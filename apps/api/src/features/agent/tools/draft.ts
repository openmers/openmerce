type Json = Record<string, unknown>

/**
 * Draft-first, enforced at the tool boundary and not in the prompt (§1.2): a created product is always a
 * draft, and the agent cannot publish an existing one. Publishing stays a human action.
 */
export function enforceDraft(
  name: string,
  input: unknown,
): { input: unknown } | { error: "DRAFT_ONLY" } {
  const args = (input ?? {}) as Json
  if (name === "products_create") return { input: { ...args, status: "draft" } }
  if (name === "products_upsertMany") {
    // Forcing `draft` would unpublish an existing live product; a new one is a draft by default.
    const items = Array.isArray(args.items) ? (args.items as Json[]) : []
    if (items.some((item) => item.status === "active")) return { error: "DRAFT_ONLY" }
    return { input }
  }
  if (name === "products_createMany") {
    const items = Array.isArray(args.items) ? (args.items as Json[]) : []
    return { input: { ...args, items: items.map((item) => ({ ...item, status: "draft" })) } }
  }
  if (name === "products_update") {
    const patch = (args.patch ?? {}) as Json
    if (patch.status === "active") return { error: "DRAFT_ONLY" }
  }
  // Promotions: a promotion the agent creates starts disabled; enabling one stays a human action.
  if (name === "promotions_create") return { input: { ...args, enabled: false } }
  if (name === "promotions_update") {
    const patch = (args.patch ?? {}) as Json
    if (patch.enabled === true) return { error: "DRAFT_ONLY" }
  }
  // Payment methods: one the agent creates starts disabled; enabling it stays a human action.
  if (name === "payment_methods_create") return { input: { ...args, enabled: false } }
  if (name === "payment_methods_update") {
    const patch = (args.patch ?? {}) as Json
    if (patch.enabled === true) return { error: "DRAFT_ONLY" }
  }
  return { input }
}
