import type { RuleDef } from "./promotionsRegistry"

export type { RuleDef, RuleFieldDef, RuleFieldKind } from "./promotionsRegistry"
export { ACTION_DEFS, CONDITION_DEFS } from "./promotionsRegistry"

/** One rule as edited in the form: integers and lists stay text until submit. */
export type RuleForm = { id: string; code: string; args: Record<string, string | boolean> }

export type RuleInput = { code: string; args: Record<string, unknown> }

let nextRuleId = 0
function newRuleId(): string {
  nextRuleId += 1
  return `rule-${nextRuleId}`
}

export function findDef(defs: RuleDef[], code: string): RuleDef | undefined {
  return defs.find((def) => def.code === code)
}

/** A fresh rule with every field at its neutral value. */
export function emptyRule(def: RuleDef): RuleForm {
  const args: Record<string, string | boolean> = {}
  for (const field of def.fields) {
    args[field.name] = field.kind === "bool" ? (field.defaultValue ?? false) : ""
  }
  return { id: newRuleId(), code: def.code, args }
}

/** Stored `args` → editable values; unknown keys are ignored (the registry owns the shape). */
export function ruleToForm(code: string, args: Record<string, unknown>, defs: RuleDef[]): RuleForm {
  const def = findDef(defs, code)
  if (!def) return { id: newRuleId(), code, args: {} }
  const values: Record<string, string | boolean> = {}
  for (const field of def.fields) {
    const value = args[field.name]
    if (field.kind === "bool") {
      values[field.name] = typeof value === "boolean" ? value : (field.defaultValue ?? false)
    } else if (field.kind === "intList") {
      values[field.name] = Array.isArray(value) ? value.join(", ") : ""
    } else {
      values[field.name] = typeof value === "number" ? String(value) : ""
    }
  }
  return { id: newRuleId(), code, args: values }
}

function rangeOf(field: RuleDef["fields"][number]): string {
  if (field.max !== undefined) return `between ${field.min ?? 0} and ${field.max}`
  if (field.min !== undefined) return `at least ${field.min}`
  return "a valid integer"
}

/** One form rule → contract rule, or the first readable error. */
export function parseRule(rule: RuleForm, def: RuleDef): { rule?: RuleInput; error?: string } {
  const args: Record<string, unknown> = {}
  for (const field of def.fields) {
    const raw = rule.args[field.name]
    if (field.kind === "bool") {
      args[field.name] = typeof raw === "boolean" ? raw : (field.defaultValue ?? false)
      continue
    }
    const text = typeof raw === "string" ? raw.trim() : ""
    if (text === "") {
      if (field.optional) continue
      return { error: `${def.label}: ${field.label} is required.` }
    }
    if (field.kind === "int") {
      const value = Number(text)
      const inRange =
        Number.isInteger(value) &&
        (field.min === undefined || value >= field.min) &&
        (field.max === undefined || value <= field.max)
      if (!inRange) {
        return { error: `${def.label}: ${field.label} must be ${rangeOf(field)}.` }
      }
      args[field.name] = value
      continue
    }
    const values: number[] = []
    for (const part of text.split(",")) {
      const trimmed = part.trim()
      if (trimmed === "") continue
      const value = Number(trimmed)
      if (!Number.isInteger(value) || value < 1) {
        return {
          error: `${def.label}: ${field.label} must be comma-separated positive integers.`,
        }
      }
      values.push(value)
    }
    if (values.length === 0) {
      return { error: `${def.label}: ${field.label} is required.` }
    }
    args[field.name] = values
  }
  return { rule: { code: def.code, args } }
}

/** Parses a whole rule list; invalid rules are reported and left out of `rules`. */
export function parseRules(
  rules: RuleForm[],
  defs: RuleDef[],
): { rules: RuleInput[]; errors: string[] } {
  const parsed: RuleInput[] = []
  const errors: string[] = []
  rules.forEach((rule, index) => {
    const def = findDef(defs, rule.code)
    if (!def) {
      errors.push(`Rule ${index + 1} uses an unknown operation.`)
      return
    }
    const result = parseRule(rule, def)
    if (result.rule) parsed.push(result.rule)
    else if (result.error) errors.push(result.error)
  })
  return { rules: parsed, errors }
}
