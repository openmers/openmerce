// Mirrors the built-in handler argument schemas in
// `packages/core/src/features/payments/handlers/` for the admin form. The admin bundle must not
// import core; the API still validates every argument against the real schema. Secret-bearing
// fields are intentionally not mirrored, so the form never asks for or sends them.

export type HandlerForm = Record<string, string>

export type HandlerFieldDef = {
  name: string
  label: string
  kind: "string" | "optionalString" | "int" | "optionalInt"
  min?: number
  max?: number
  maxLength?: number
  pattern?: RegExp
  patternHint?: string
  /** Strip spaces and upper-case before validating. */
  compact?: boolean
  defaultValue?: string
  hint?: string
}

export type HandlerDef = {
  code: string
  label: string
  description: string
  fields: HandlerFieldDef[]
}

const bankTransfer: HandlerDef = {
  code: "bankTransfer",
  label: "Bank transfer",
  description: "Manual transfer; the admin matches incoming payments by reference.",
  fields: [
    { name: "accountName", label: "Account name", kind: "string", maxLength: 140 },
    {
      name: "iban",
      label: "IBAN",
      kind: "string",
      compact: true,
      maxLength: 34,
      pattern: /^[A-Z]{2}[0-9]{2}[A-Z0-9]{10,30}$/,
      patternHint: "Two country letters, two check digits and 10–30 alphanumeric characters.",
    },
    { name: "bankName", label: "Bank name", kind: "optionalString", maxLength: 140 },
    {
      name: "expiresInHours",
      label: "Reservation expires in hours",
      kind: "int",
      min: 1,
      max: 720,
      defaultValue: "72",
    },
  ],
}

const cashOnDelivery: HandlerDef = {
  code: "cashOnDelivery",
  label: "Cash on delivery",
  description: "Paid at the door; the order is confirmed without a payment row.",
  fields: [
    {
      name: "fee",
      label: "Service fee (minor units)",
      kind: "optionalInt",
      min: 0,
      hint: "Empty means no service fee.",
    },
  ],
}

export const HANDLER_DEFS: HandlerDef[] = [bankTransfer, cashOnDelivery]

export function findHandler(code: string): HandlerDef | undefined {
  return HANDLER_DEFS.find((def) => def.code === code)
}

export function handlerLabel(code: string): string {
  return findHandler(code)?.label ?? code
}

/** A fresh argument set with the schema defaults; secrets are never part of the mirror. */
export function emptyHandlerArgs(def: HandlerDef): HandlerForm {
  const form: HandlerForm = {}
  for (const field of def.fields) form[field.name] = field.defaultValue ?? ""
  return form
}

/** Stored `handlerArgs` → editable values; unknown keys are ignored (the mirror owns the shape). */
export function handlerToForm(code: string, args: Record<string, unknown>): HandlerForm {
  const def = findHandler(code)
  if (!def) return {}
  const form: HandlerForm = {}
  for (const field of def.fields) {
    const value = args[field.name]
    if (field.kind === "int" || field.kind === "optionalInt") {
      form[field.name] = typeof value === "number" ? String(value) : (field.defaultValue ?? "")
    } else {
      form[field.name] = typeof value === "string" ? value : (field.defaultValue ?? "")
    }
  }
  return form
}

function parseString(
  raw: string | undefined,
  field: HandlerFieldDef,
): { value?: string; error?: string } {
  // IBANs are usually pasted in groups of four.
  const input = field.compact ? (raw ?? "").replace(/\s+/g, "").toUpperCase() : (raw ?? "")
  const text = input.trim()
  if (text === "") return field.kind === "optionalString" ? {} : { error: "required" }
  if (field.maxLength !== undefined && text.length > field.maxLength) return { error: "tooLong" }
  if (field.pattern && !field.pattern.test(text)) return { error: "pattern" }
  return { value: text }
}

function parseIntField(
  raw: string | undefined,
  field: HandlerFieldDef,
): { value?: number; error?: string } {
  const text = (raw ?? "").trim()
  if (text === "") {
    // An empty field must never become 0: required is an error, optional is omitted.
    return field.kind === "optionalInt" ? {} : { error: "required" }
  }
  const value = Number(text)
  if (!Number.isInteger(value)) return { error: "invalid" }
  if (field.min !== undefined && value < field.min) return { error: "invalid" }
  if (field.max !== undefined && value > field.max) return { error: "invalid" }
  return { value }
}

function describe(field: HandlerFieldDef, error: string): string {
  if (error === "required") return `${field.label} is required.`
  if (error === "tooLong") return `${field.label} must be at most ${field.maxLength} characters.`
  if (error === "pattern") return `${field.label}: ${field.patternHint ?? "invalid format."}`
  if (field.max !== undefined) {
    return `${field.label} must be a whole number between ${field.min ?? 0} and ${field.max}.`
  }
  if (field.min !== undefined) {
    return `${field.label} must be a whole number of ${field.min} or more.`
  }
  return `${field.label} must be a whole number.`
}

/** One handler's form values → the exact `handlerArgs` object, or a readable error. */
export function parseHandlerArgs(
  def: HandlerDef,
  form: HandlerForm,
): { args?: Record<string, unknown>; error?: string } {
  const args: Record<string, unknown> = {}
  for (const field of def.fields) {
    const result =
      field.kind === "int" || field.kind === "optionalInt"
        ? parseIntField(form[field.name], field)
        : parseString(form[field.name], field)
    if (result.error) return { error: describe(field, result.error) }
    if (result.value !== undefined) args[field.name] = result.value
  }
  return { args }
}
