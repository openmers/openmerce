import type { z } from "zod"
import type { CustomFieldDefinitions } from "../../config/types"

export type CustomFieldsResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; errors: Record<string, string> }

/** Validates a write: unknown keys are rejected, every known key must match its schema. */
export function validateCustomFields(
  definitions: CustomFieldDefinitions,
  values: Readonly<Record<string, unknown>>,
): CustomFieldsResult {
  const value: Record<string, unknown> = {}
  const errors: Record<string, string> = {}
  for (const [key, raw] of Object.entries(values)) {
    const schema: z.ZodType | undefined = Object.hasOwn(definitions, key)
      ? definitions[key]
      : undefined
    if (!schema) {
      errors[key] = "Unknown custom field."
      continue
    }
    const parsed = schema.safeParse(raw)
    if (parsed.success) value[key] = parsed.data
    else errors[key] = parsed.error.issues[0]?.message ?? "Invalid value."
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value }
}

/** Drops stored keys whose definition was removed; the data stays stored, only hidden. */
export function stripUnknown(
  definitions: CustomFieldDefinitions,
  stored: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(stored).filter(([key]) => Object.hasOwn(definitions, key)),
  )
}
