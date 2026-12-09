export type SectionRef = { kind: "product" | "collection" | "page"; id: string }
export type Section = { type: string; settings: unknown }

const KINDS = new Set(["product", "collection", "page"])

function walk(value: unknown, out: Map<string, SectionRef>, depth: number): void {
  if (depth > 8 || typeof value !== "object" || value === null) return
  if (Array.isArray(value)) {
    for (const item of value) walk(item, out, depth + 1)
    return
  }
  const { kind, id } = value as Record<string, unknown>
  if (typeof kind === "string" && KINDS.has(kind) && typeof id === "string") {
    out.set(`${kind}:${id}`, { kind: kind as SectionRef["kind"], id })
    return
  }
  for (const child of Object.values(value)) walk(child, out, depth + 1)
}

/** Unique product, collection and page references used by a page's sections, for one batch read. */
export function collectRefs(sections: readonly Section[]): SectionRef[] {
  const out = new Map<string, SectionRef>()
  for (const section of sections) walk(section.settings, out, 0)
  return [...out.values()]
}
