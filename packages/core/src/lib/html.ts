// One HTML escaper for everything core prints as HTML: notification templates and generated
// documents. Named entities; the apostrophe is escaped too so values are safe in attributes.
const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

/** Escapes `&`, `<`, `>`, `"` and `'`; every dynamic value printed as HTML goes through this. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] ?? character)
}
