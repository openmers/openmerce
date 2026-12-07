// Mirrors the built-in calculator argument schemas in
// `packages/core/src/features/shipping/calculators/` for the admin form. The admin bundle must not
// import core; the API still validates every argument against the real schema.

export type TierForm = { id: string; upTo: string; amount: string }
export type CalcValue = string | TierForm[]
export type CalcForm = Record<string, CalcValue>

export type CalcFieldDef = {
  name: string
  label: string
  kind: "int" | "optionalInt" | "tiers"
  min?: number
  hint?: string
}

export type CalcDef = {
  code: string
  label: string
  description: string
  fields: CalcFieldDef[]
}

const money: CalcFieldDef = {
  name: "amount",
  label: "Amount (minor units)",
  kind: "int",
  min: 0,
}

const fallback: CalcFieldDef = {
  name: "fallbackAmount",
  label: "Fallback amount (minor units)",
  kind: "optionalInt",
  min: 0,
  hint: "Used when weight or size is unknown. Empty means not eligible.",
}

const tiers: CalcFieldDef = { name: "tiers", label: "Tiers", kind: "tiers" }

export const CALCULATOR_DEFS: CalcDef[] = [
  {
    code: "flat",
    label: "Flat fee",
    description: "One fixed fee for every order.",
    fields: [{ ...money }],
  },
  {
    code: "freeOver",
    label: "Free over threshold",
    description: "Free when the cart subtotal reaches the threshold, otherwise the fee applies.",
    fields: [{ name: "threshold", label: "Threshold (minor units)", kind: "int", min: 0 }, money],
  },
  {
    code: "weightTier",
    label: "Weight tiers",
    description: "Fee by the total weight of physical items, in grams.",
    fields: [tiers, fallback],
  },
  {
    code: "desi",
    label: "Desi tiers",
    description: "Fee by volumetric weight: volume (cm³) divided by a carrier divisor.",
    fields: [
      { name: "divisor", label: "Divisor", kind: "int", min: 1, hint: "Volume (cm³) / divisor." },
      tiers,
      fallback,
    ],
  },
]

export function findCalculator(code: string): CalcDef | undefined {
  return CALCULATOR_DEFS.find((def) => def.code === code)
}

export function calculatorLabel(code: string): string {
  return findCalculator(code)?.label ?? code
}

let nextTierId = 0
function newTierId(): string {
  nextTierId += 1
  return `tier-${nextTierId}`
}

/** A fresh empty tier row with a stable id for React keys. */
export function emptyTier(): TierForm {
  return { id: newTierId(), upTo: "", amount: "" }
}

/** A fresh argument set with neutral values; a tiered calculator starts with one empty row. */
export function emptyCalculatorArgs(def: CalcDef): CalcForm {
  const form: CalcForm = {}
  for (const field of def.fields) {
    form[field.name] = field.kind === "tiers" ? [emptyTier()] : ""
  }
  return form
}

/** Stored `calculatorArgs` → editable values; unknown keys are ignored (the mirror owns the shape). */
export function calculatorToForm(code: string, args: Record<string, unknown>): CalcForm {
  const def = findCalculator(code)
  if (!def) return {}
  const form: CalcForm = {}
  for (const field of def.fields) {
    const value = args[field.name]
    if (field.kind === "tiers") {
      form[field.name] = Array.isArray(value)
        ? value.map((tier) => {
            const row = (tier ?? {}) as { upTo?: unknown; amount?: unknown }
            return {
              id: newTierId(),
              upTo: typeof row.upTo === "number" ? String(row.upTo) : "",
              amount: typeof row.amount === "number" ? String(row.amount) : "",
            }
          })
        : []
    } else {
      form[field.name] = typeof value === "number" ? String(value) : ""
    }
  }
  return form
}

function parseIntField(
  raw: CalcValue | undefined,
  field: CalcFieldDef,
): { value?: number; error?: string } {
  const text = typeof raw === "string" ? raw.trim() : ""
  if (text === "") return field.kind === "optionalInt" ? {} : { error: "required" }
  const value = Number(text)
  if (!Number.isInteger(value) || (field.min !== undefined && value < field.min)) {
    return { error: "invalid" }
  }
  return { value }
}

function parseTiers(raw: CalcValue | undefined): { tiers?: unknown[]; error?: string } {
  const rows = Array.isArray(raw) ? raw : []
  if (rows.length === 0) return { error: "Add at least one tier." }
  const parsed: { upTo: number | null; amount: number }[] = []
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index] as TierForm
    const amount = Number(row.amount.trim())
    // `Number("")` is 0, which would silently make the tier free.
    if (row.amount.trim() === "" || !Number.isInteger(amount) || amount < 0) {
      return { error: `Tier ${index + 1}: amount must be a whole number of 0 or more.` }
    }
    const upToText = row.upTo.trim()
    const upTo = upToText === "" ? null : Number(upToText)
    if (upTo !== null && (!Number.isInteger(upTo) || upTo < 1)) {
      return { error: `Tier ${index + 1}: upper bound must be a positive whole number.` }
    }
    const previous = parsed[index - 1]
    if (previous) {
      if (previous.upTo === null) {
        return { error: "Only the last tier may have an empty upper bound." }
      }
      if (upTo !== null && upTo <= previous.upTo) {
        return { error: `Tier ${index + 1}: upper bound must be larger than the previous tier.` }
      }
    }
    parsed.push({ upTo, amount })
  }
  return { tiers: parsed }
}

/**
 * One calculator's form values → the exact `calculatorArgs` object, or a readable error. Mirrors
 * `tiers.ts`: bounds increase, and an unbounded (`null`) tier may only be the last.
 */
export function parseCalculatorArgs(
  def: CalcDef,
  form: CalcForm,
): { args?: Record<string, unknown>; error?: string } {
  const args: Record<string, unknown> = {}
  for (const field of def.fields) {
    if (field.kind === "tiers") {
      const result = parseTiers(form[field.name])
      if (result.error) return { error: result.error }
      args[field.name] = result.tiers
      continue
    }
    const result = parseIntField(form[field.name], field)
    if (result.error === "required") return { error: `${field.label} is required.` }
    if (result.error === "invalid") {
      return { error: `${field.label} must be a whole number of ${field.min ?? 0} or more.` }
    }
    if (result.value !== undefined) args[field.name] = result.value
  }
  return { args }
}
