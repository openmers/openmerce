import { eq, isNotNull, isNull, ne, type SQL, sql } from "drizzle-orm"
import { AccessPolicyError } from "./errors"
import { type PolicyResource, SCOPE_FIELDS, type ScopeField } from "./scopeFields"

// 06-guvenlik-ve-yetki.md: the condition is a closed schema bound to scope columns only; compiled
// once into a single SQL condition. Unknown fields and operators throw — a typo must never widen
// the result set. Values are only ever bound as parameters, never interpolated into SQL text.

export const POLICY_OPERATORS = ["eq", "ne", "in", "not_in", "is_null", "is_not_null"] as const
export type PolicyOperator = (typeof POLICY_OPERATORS)[number]

/**
 * Guard against absurd policies. D1 allows 100 bound parameters per statement (measured 2026-12-06),
 * and every list value is one parameter next to the endpoint's own filters, so stay well below it.
 */
export const MAX_LIST_VALUES = 50

/**
 * A compiled scope. `allowAll` exists only when the admin has no policy for the resource (the
 * documented behaviour); it is never produced by `compilePolicy`, so a stored policy cannot widen.
 */
export type CompiledScope =
  | { kind: "allowAll" }
  | {
      kind: "deny"
      resource: PolicyResource
      where: SQL
      reason: "empty_condition" | "invalid_condition"
    }
  | { kind: "condition"; resource: PolicyResource; where: SQL; fields: readonly string[] }

/** Explicit allow-all for "no policy configured"; the only way to get an unrestricted scope. */
export function allowAllScope(): CompiledScope {
  return { kind: "allowAll" }
}

/**
 * Policy condition JSON → Drizzle `SQL`. Top-level keys are AND-ed; a key is either a shorthand
 * (`value` = eq, array = in, null = is_null) or `{ op, value }`. An empty object denies everything:
 * a policy that constrains nothing is almost certainly a mistake, and the safe reading is "no rows".
 */
export function compilePolicy(resource: PolicyResource, condition: unknown): CompiledScope {
  const scope = SCOPE_FIELDS[resource]
  if (!scope) {
    throw new AccessPolicyError("UNKNOWN_RESOURCE", `no scope fields for resource: ${resource}`, {
      resource,
    })
  }
  if (!isRecord(condition)) {
    throw new AccessPolicyError("INVALID_VALUE", "policy condition must be an object")
  }
  const names = Object.keys(condition)
  if (names.length === 0) {
    return { kind: "deny", resource, where: sql`0 = 1`, reason: "empty_condition" }
  }
  const parts = names.map((name) => {
    const field = scope.fields[name]
    if (!field) {
      throw new AccessPolicyError("UNKNOWN_FIELD", `field is not a scope field: ${name}`, {
        field: name,
        resource,
        allowed: Object.keys(scope.fields),
      })
    }
    return compileField(field, name, condition[name])
  })
  return { kind: "condition", resource, where: sql.join(parts, sql` AND `), fields: names }
}

function compileField(field: ScopeField, name: string, input: unknown): SQL {
  const { op, value } = parseOperator(name, input)
  switch (op) {
    case "eq":
      return compare(field, "eq", scalar(name, value))
    case "ne":
      return compare(field, "ne", scalar(name, value))
    case "in":
    case "not_in": {
      const values = scalarList(name, value)
      const each = values.map((v) => compare(field, "eq", v))
      const any = sql`(${sql.join(each, sql` OR `)})`
      return op === "in" ? any : sql`NOT ${any}`
    }
    case "is_null":
    case "is_not_null": {
      if (value !== undefined && value !== null) {
        throw new AccessPolicyError("INVALID_VALUE", `${name}: ${op} takes no value`, {
          field: name,
        })
      }
      if (field.kind === "column") {
        return op === "is_null" ? isNull(field.column) : isNotNull(field.column)
      }
      return op === "is_null" ? sql`NOT (${field.any})` : sql`(${field.any})`
    }
  }
}

/** A single comparison: direct column, or link-table membership. */
function compare(field: ScopeField, op: "eq" | "ne", value: string | number): SQL {
  if (field.kind === "column") {
    return op === "eq" ? eq(field.column, value) : ne(field.column, value)
  }
  const hit = field.match(value)
  return op === "eq" ? hit : sql`NOT (${hit})`
}

function parseOperator(name: string, input: unknown): { op: PolicyOperator; value: unknown } {
  if (Array.isArray(input)) return { op: "in", value: input }
  if (isRecord(input) && "op" in input) {
    const extra = Object.keys(input).filter((key) => key !== "op" && key !== "value")
    if (extra.length > 0) {
      throw new AccessPolicyError(
        "INVALID_VALUE",
        `${name}: unexpected keys: ${extra.join(", ")}`,
        {
          field: name,
        },
      )
    }
    const op = input.op
    if (typeof op !== "string" || !isOperator(op)) {
      throw new AccessPolicyError("UNKNOWN_OPERATOR", `${name}: unknown operator: ${String(op)}`, {
        field: name,
        allowed: POLICY_OPERATORS,
      })
    }
    return { op, value: input.value }
  }
  if (input === null) return { op: "is_null", value: null }
  if (typeof input === "string" || typeof input === "number") {
    return { op: "eq", value: input }
  }
  throw new AccessPolicyError("INVALID_VALUE", `${name}: unsupported condition value`, {
    field: name,
  })
}

function scalar(name: string, value: unknown): string | number {
  if (typeof value === "string") return value
  if (typeof value === "number" && Number.isFinite(value)) return value
  throw new AccessPolicyError("INVALID_VALUE", `${name}: expected a string or number`, {
    field: name,
  })
}

function scalarList(name: string, value: unknown): (string | number)[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new AccessPolicyError("INVALID_VALUE", `${name}: expected a non-empty array`, {
      field: name,
    })
  }
  if (value.length > MAX_LIST_VALUES) {
    throw new AccessPolicyError("INVALID_VALUE", `${name}: at most ${MAX_LIST_VALUES} values`, {
      field: name,
    })
  }
  return value.map((item) => scalar(name, item))
}

function isOperator(value: string): value is PolicyOperator {
  return (POLICY_OPERATORS as readonly string[]).includes(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
