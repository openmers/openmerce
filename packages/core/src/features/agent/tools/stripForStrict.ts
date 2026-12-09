const UNSUPPORTED = new Set(["minLength", "maxLength", "minItems", "maxItems"])

/** Deep copy of a JSON Schema without the length keywords strict tool schemas do not accept. */
export function stripForStrict<T>(schema: T): T {
  if (Array.isArray(schema)) return schema.map((item) => stripForStrict(item)) as T
  if (typeof schema !== "object" || schema === null) return schema
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([key]) => !UNSUPPORTED.has(key))
      .map(([key, value]) => [key, stripForStrict(value)]),
  ) as T
}
