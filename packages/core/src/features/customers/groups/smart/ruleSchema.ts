import { consentChannels, consentPurposes, customerSources } from "@openmers/db"
import { z } from "zod"

// Closed smart-group rule schema (docs/05-ticaret/11-musteriler.md section 5.2).
// A rule is a tree of groups (`all`/`any`) at most two levels deep with at most 12 leaf conditions.

export const RULE_MAX_CONDITIONS = 12
export const RULE_MAX_DEPTH = 2

const nonNegativeInt = z.number().int().min(0)
const currencyCode = z.string().regex(/^[A-Za-z]{3}$/, "expected a three-letter currency code")
const countryCode = z.string().regex(/^[A-Za-z]{2}$/, "expected a two-letter country code")

const countSchema = z.strictObject({
  field: z.enum(["orders_count", "paid_orders_count"]),
  op: z.enum([">=", "<=", "="]),
  value: nonNegativeInt,
})

const totalPaidSchema = z.strictObject({
  field: z.literal("total_paid"),
  currency: currencyCode,
  op: z.enum([">=", "<="]),
  value: nonNegativeInt,
})

const dateSchema = z.strictObject({
  field: z.enum(["last_order_at", "first_order_at", "created_at"]),
  op: z.enum(["within_days", "older_than_days"]),
  value: nonNegativeInt,
})

const flagSchema = z.strictObject({
  field: z.enum(["has_account", "email_verified"]),
  value: z.boolean(),
})

const countrySchema = z.strictObject({
  field: z.literal("country"),
  op: z.literal("in"),
  value: z.array(countryCode).min(1),
})

const labelSchema = z.strictObject({
  field: z.enum(["tag", "group"]),
  op: z.enum(["in", "not_in"]),
  value: z.array(z.string().trim().min(1)).min(1),
})

const sourceSchema = z.strictObject({
  field: z.literal("source"),
  op: z.enum(["in", "not_in"]),
  value: z.array(z.enum(customerSources)).min(1),
})

const consentSchema = z.strictObject({
  field: z.literal("consent"),
  channel: z.enum(consentChannels),
  purpose: z.enum(consentPurposes),
  value: z.enum(["granted", "withdrawn"]),
})

export type CountCondition = z.infer<typeof countSchema>
export type TotalPaidCondition = z.infer<typeof totalPaidSchema>
export type DateCondition = z.infer<typeof dateSchema>
export type FlagCondition = z.infer<typeof flagSchema>
export type CountryCondition = z.infer<typeof countrySchema>
export type LabelCondition = z.infer<typeof labelSchema>
export type SourceCondition = z.infer<typeof sourceSchema>
export type ConsentCondition = z.infer<typeof consentSchema>

export type LeafCondition =
  | CountCondition
  | TotalPaidCondition
  | DateCondition
  | FlagCondition
  | CountryCondition
  | LabelCondition
  | SourceCondition
  | ConsentCondition

export type RuleGroup = { all?: Cond[]; any?: Cond[] }
export type Cond = LeafCondition | RuleGroup
export type Rule = RuleGroup

export type ValidateRuleResult = { ok: true; rule: Rule } | { ok: false; errors: string[] }

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function schemaFor(field: string): z.ZodType<LeafCondition> | null {
  switch (field) {
    case "orders_count":
    case "paid_orders_count":
      return countSchema
    case "total_paid":
      return totalPaidSchema
    case "last_order_at":
    case "first_order_at":
    case "created_at":
      return dateSchema
    case "has_account":
    case "email_verified":
      return flagSchema
    case "country":
      return countrySchema
    case "tag":
    case "group":
      return labelSchema
    case "source":
      return sourceSchema
    case "consent":
      return consentSchema
    default:
      return null
  }
}

function formatIssues(path: string, issues: z.core.$ZodIssue[]): string[] {
  return issues.map((issue) => {
    const where = issue.path.length ? `.${issue.path.map(String).join(".")}` : ""
    return `${path}${where}: ${issue.message}`
  })
}

function normalize(condition: LeafCondition): LeafCondition {
  switch (condition.field) {
    case "total_paid":
      return { ...condition, currency: condition.currency.toUpperCase() }
    case "country":
      return { ...condition, value: condition.value.map((code) => code.toUpperCase()) }
    case "tag":
      return { ...condition, value: condition.value.map((tag) => tag.trim().toLowerCase()) }
    case "group":
      return { ...condition, value: condition.value.map((name) => name.trim()) }
    default:
      return condition
  }
}

function parseLeaf(
  value: Record<string, unknown>,
  path: string,
  errors: string[],
): LeafCondition | null {
  const field = value.field
  if (typeof field !== "string") {
    errors.push(`${path}: "field" is required`)
    return null
  }
  const schema = schemaFor(field)
  if (!schema) {
    errors.push(`${path}: unknown field "${field}"`)
    return null
  }
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    errors.push(...formatIssues(path, parsed.error.issues))
    return null
  }
  return normalize(parsed.data)
}

type Counter = { leaves: number }

function parseGroup(
  value: unknown,
  path: string,
  depth: number,
  counter: Counter,
  errors: string[],
): RuleGroup | null {
  if (!isPlainObject(value)) {
    errors.push(`${path}: expected a rule object`)
    return null
  }
  const extra = Object.keys(value).filter((key) => key !== "all" && key !== "any")
  if (extra.length > 0) {
    errors.push(`${path}: unexpected key(s): ${extra.join(", ")}`)
  }
  if (!("all" in value) && !("any" in value)) {
    errors.push(`${path}: a rule needs "all" or "any" with conditions`)
    return null
  }
  const group: RuleGroup = {}
  for (const key of ["all", "any"] as const) {
    if (!(key in value)) continue
    const items = value[key]
    if (!Array.isArray(items) || items.length === 0) {
      errors.push(`${path}.${key}: expected a non-empty array`)
      continue
    }
    const parsedItems: Cond[] = []
    for (let index = 0; index < items.length; index += 1) {
      const itemPath = `${path}.${key}[${index}]`
      const item = items[index]
      if (!isPlainObject(item)) {
        errors.push(`${itemPath}: expected a condition object`)
        continue
      }
      if ("field" in item) {
        counter.leaves += 1
        if (counter.leaves > RULE_MAX_CONDITIONS) {
          errors.push(`${path}: at most ${RULE_MAX_CONDITIONS} conditions are allowed`)
          return null
        }
        const leaf = parseLeaf(item, itemPath, errors)
        if (leaf) parsedItems.push(leaf)
        continue
      }
      if ("all" in item || "any" in item) {
        if (depth >= RULE_MAX_DEPTH) {
          errors.push(`${itemPath}: nesting deeper than ${RULE_MAX_DEPTH} levels is not allowed`)
          continue
        }
        const nested = parseGroup(item, itemPath, depth + 1, counter, errors)
        if (nested) parsedItems.push(nested)
        continue
      }
      errors.push(`${itemPath}: expected "field" or a nested group`)
    }
    if (parsedItems.length > 0) group[key] = parsedItems
  }
  if (!group.all && !group.any) {
    errors.push(`${path}: no valid conditions`)
    return null
  }
  return group
}

/** Validates and normalizes a smart-group rule. Never touches the database. */
export function validateRule(input: unknown): ValidateRuleResult {
  const errors: string[] = []
  const counter: Counter = { leaves: 0 }
  const rule = parseGroup(input, "rule", 1, counter, errors)
  if (!rule || errors.length > 0) return { ok: false, errors }
  return { ok: true, rule }
}
