// Editor model for a product's `personalization` definition (05-sepet §1.1). The API stores the
// definition as JSON; this module maps it to flat form rows and merges edits back without dropping
// server-only properties (surcharge, pattern, per-language labels, image limits, ...).

export const PERSONALIZATION_TYPES = ["text", "select", "image", "boolean"] as const
export type PersonalizationFieldType = (typeof PERSONALIZATION_TYPES)[number]

export const personalizationTypeLabel: Record<PersonalizationFieldType, string> = {
  text: "Text",
  select: "Select",
  image: "Image",
  boolean: "Checkbox",
}

let nextId = 0

function newId(): string {
  nextId += 1
  return `personalization-field-${nextId}`
}

export type PersonalizationFieldValues = {
  /** Stable React key for this editor row; never sent to the server. */
  id: string
  key: string
  label: string
  type: PersonalizationFieldType
  required: boolean
  /** Text field only; kept as a string for the input element. */
  maxLength: string
  multiline: boolean
  /** Select field only; comma-separated for the input element. */
  options: string
  /** Original server object, so unknown properties survive a save. */
  source: unknown
}

export type PersonalizationValues = {
  enabled: boolean
  fields: PersonalizationFieldValues[]
}

const KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/
const MAX_FIELDS = 10
const MAX_OPTIONS = 50

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isFieldType(value: unknown): value is PersonalizationFieldType {
  return PERSONALIZATION_TYPES.includes(value as PersonalizationFieldType)
}

function labelText(raw: unknown, lang: string): string | undefined {
  if (typeof raw === "string") return raw
  if (!isRecord(raw)) return undefined
  const localized = raw[lang]
  if (typeof localized === "string") return localized
  return Object.values(raw).find((value): value is string => typeof value === "string")
}

export function emptyPersonalizationField(): PersonalizationFieldValues {
  return {
    id: newId(),
    key: "",
    label: "",
    type: "text",
    required: false,
    maxLength: "250",
    multiline: false,
    options: "",
    source: null,
  }
}

/** Stored definition → editable rows. A malformed or disabled definition starts disabled/empty. */
export function toPersonalizationValues(raw: unknown, lang = "en"): PersonalizationValues {
  if (!isRecord(raw) || raw.enabled !== true || !Array.isArray(raw.fields)) {
    return { enabled: false, fields: [] }
  }
  return {
    enabled: true,
    fields: raw.fields.filter(isRecord).map((field) => ({
      id: newId(),
      key: typeof field.key === "string" ? field.key : "",
      label: labelText(field.label, lang) ?? "",
      type: isFieldType(field.type) ? field.type : "text",
      required: field.required === true,
      maxLength: String(typeof field.maxLength === "number" ? field.maxLength : 250),
      multiline: field.multiline === true,
      options: Array.isArray(field.options)
        ? field.options.filter((option): option is string => typeof option === "string").join(", ")
        : "",
      source: field,
    })),
  }
}

export function splitOptions(value: string): string[] {
  return value
    .split(",")
    .map((option) => option.trim())
    .filter((option) => option !== "")
}

function buildField(row: PersonalizationFieldValues, lang: string): Record<string, unknown> {
  const original = isRecord(row.source) ? row.source : {}
  const field: Record<string, unknown> = {
    ...original,
    key: row.key.trim(),
    required: row.required,
    type: row.type,
  }

  const originalLabel = labelText(original.label, lang)
  if (originalLabel !== undefined && originalLabel === row.label) {
    // Keep the server's value as-is (it may be a per-language object).
  } else if (row.label.trim() === "") {
    delete field.label
  } else if (isRecord(original.label)) {
    field.label = { ...original.label, [lang]: row.label }
  } else {
    field.label = row.label
  }

  if (row.type === "text") {
    const parsed = Number.parseInt(row.maxLength, 10)
    field.maxLength = Number.isFinite(parsed) ? Math.min(1000, Math.max(1, parsed)) : 250
    field.multiline = row.multiline
  } else {
    delete field.maxLength
    delete field.multiline
    delete field.pattern
  }

  if (row.type === "select") {
    field.options = splitOptions(row.options)
  } else {
    delete field.options
  }
  if (row.type !== "image") {
    delete field.maxBytes
    delete field.mime
  }
  if (typeof field.customizesGoods !== "boolean") {
    field.customizesGoods = row.type !== "boolean"
  }
  return field
}

/**
 * Editable rows → stored definition. Top-level server properties (`surcharge`, ...) and each
 * field's unknown properties are carried over; turning the feature off clears the definition.
 */
export function toPersonalizationPatch(
  value: PersonalizationValues,
  base: unknown,
  lang = "en",
): Record<string, unknown> {
  if (!value.enabled) return { enabled: false }
  const definition = isRecord(base) ? base : {}
  return {
    ...definition,
    enabled: true,
    fields: value.fields.map((row) => buildField(row, lang)),
  }
}

/** True when saving would change the stored definition; skips writing `{ enabled: false }` onto `null`. */
export function personalizationChanged(value: PersonalizationValues, base: unknown): boolean {
  if (value.enabled) return true
  return base !== null && base !== undefined
}

/** Client-side mirror of the stored schema; the first problem is shown under the section. */
export function personalizationError(value: PersonalizationValues): string | null {
  if (!value.enabled) return null
  if (value.fields.length === 0) return "Add at least one field."
  if (value.fields.length > MAX_FIELDS) return `At most ${MAX_FIELDS} fields are allowed.`

  const keys = new Set<string>()
  for (const [index, row] of value.fields.entries()) {
    const position = index + 1
    const key = row.key.trim()
    if (!KEY_PATTERN.test(key)) {
      return `Field ${position}: key must match ${KEY_PATTERN.source}.`
    }
    if (keys.has(key)) return `Field ${position}: keys must be unique.`
    keys.add(key)

    if (row.type === "select") {
      const options = splitOptions(row.options)
      if (options.length === 0) return `Field ${position}: add at least one option.`
      if (options.length > MAX_OPTIONS) return `Field ${position}: at most ${MAX_OPTIONS} options.`
    }
    if (row.type === "text") {
      const maxLength = Number.parseInt(row.maxLength, 10)
      if (!Number.isInteger(maxLength) || maxLength < 1 || maxLength > 1000) {
        return `Field ${position}: max length must be between 1 and 1000.`
      }
    }
  }
  return null
}
