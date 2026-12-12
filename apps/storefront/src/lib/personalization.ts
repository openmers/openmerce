import { z } from "zod"

// Storefront view of a product's personalization definition (05-sepet §1.1). The API revalidates
// every submitted value; this only decides which inputs to render and how to read them back from a
// plain HTML form (no client-side JavaScript).

const label = z.union([z.string(), z.record(z.string(), z.string())]).optional()
const key = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/)
const base = { key, label, required: z.boolean().default(false) }

const fieldSchema = z.discriminatedUnion("type", [
  z.object({
    ...base,
    type: z.literal("text"),
    maxLength: z.number().int().min(1).max(1000).default(250),
    pattern: z.string().max(200).optional(),
    multiline: z.boolean().default(false),
  }),
  z.object({
    ...base,
    type: z.literal("select"),
    options: z.array(z.string().min(1)).min(1).max(50),
  }),
  z.object({ ...base, type: z.literal("image") }),
  z.object({ ...base, type: z.literal("boolean") }),
])

const definitionSchema = z.object({
  enabled: z.literal(true),
  fields: z.array(fieldSchema).min(1).max(10),
})

type BaseField = { key: string; label: string; required: boolean }
export type PersonalizationFieldModel =
  | (BaseField & {
      type: "text"
      maxLength: number
      pattern: string | null
      multiline: boolean
    })
  | (BaseField & { type: "select"; options: string[] })
  | (BaseField & { type: "image" })
  | (BaseField & { type: "boolean" })

export type PersonalizationModel = { fields: PersonalizationFieldModel[] }

function labelText(raw: z.infer<typeof label>, lang: string, fallback: string): string {
  if (typeof raw === "string") return raw
  return raw?.[lang] ?? fallback
}

/**
 * `product_view.data.personalization` → render model. A disabled, missing or malformed definition is
 * `null`, matching the server's "never trust the storefront flag" rule for `enabled`.
 */
export function toPersonalization(raw: unknown, lang: string): PersonalizationModel | null {
  const parsed = definitionSchema.safeParse(raw)
  if (!parsed.success) return null
  return {
    fields: parsed.data.fields.map((field): PersonalizationFieldModel => {
      const common = {
        key: field.key,
        label: labelText(field.label, lang, field.key),
        required: field.required,
      }
      if (field.type === "text") {
        return {
          ...common,
          type: "text",
          maxLength: field.maxLength,
          pattern: field.pattern ?? null,
          multiline: field.multiline,
        }
      }
      if (field.type === "select") return { ...common, type: "select", options: field.options }
      return { ...common, type: field.type }
    }),
  }
}

// `personalization[<type>][<key>]`: the field name carries the value type, so a boolean checkbox
// arrives as `true` instead of the browser's default `"on"` string.
// Image fields are not read here: their value is the media id the upload step returns.
const FIELD_NAME = /^personalization\[(text|select|boolean)\]\[([a-z][a-z0-9_]{0,39})\]$/

/**
 * Reads the submitted personalization fields. Empty strings are dropped (the server applies
 * `required`), checkboxes only appear when checked. `undefined` when nothing was submitted.
 */
export function personalizationFromFormData(
  formData: FormData,
): Record<string, string | true> | undefined {
  const value: Record<string, string | true> = {}
  for (const [name, entry] of formData.entries()) {
    const match = FIELD_NAME.exec(name)
    if (!match || typeof entry !== "string") continue
    const type = match[1]
    const key = match[2]
    if (!type || !key) continue
    if (type === "boolean") {
      value[key] = true
      continue
    }
    const text = entry.trim()
    if (text !== "") value[key] = text
  }
  return Object.keys(value).length > 0 ? value : undefined
}
