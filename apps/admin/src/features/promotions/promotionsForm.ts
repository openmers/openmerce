import type { contract } from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"
import {
  ACTION_DEFS,
  CONDITION_DEFS,
  parseRules,
  type RuleForm,
  ruleToForm,
} from "./promotionsRules"

type Client = ContractRouterClient<typeof contract>
export type PromotionDetail = Awaited<ReturnType<Client["admin"]["promotions"]["get"]>>
export type PromotionListItem = Awaited<
  ReturnType<Client["admin"]["promotions"]["list"]>
>["items"][number]
export type CreateInput = Parameters<Client["admin"]["promotions"]["create"]>[0]
export type UpdateInput = Parameters<Client["admin"]["promotions"]["update"]>[0]

export type PromotionFormValues = {
  name: string
  couponCode: string
  startsAt: string
  endsAt: string
  priority: string
  usageLimit: string
  perCustomerLimit: string
  enabled: boolean
  stackable: boolean
  applyToContract: boolean
  conditions: RuleForm[]
  actions: RuleForm[]
  channelIds: string[]
}
export type PromotionField = keyof PromotionFormValues
export type FieldErrors = Partial<Record<PromotionField | "form", string>>

export const emptyPromotion: PromotionFormValues = {
  name: "",
  couponCode: "",
  startsAt: "",
  endsAt: "",
  priority: "0",
  usageLimit: "",
  perCustomerLimit: "",
  enabled: false,
  stackable: false,
  applyToContract: false,
  conditions: [],
  actions: [],
  channelIds: [],
}

/** Epoch ms → the local `datetime-local` value; empty when unset. */
export function toLocalInput(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return ""
  const date = new Date(ms)
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** `datetime-local` → epoch ms; NaN on a broken value so contract validation reports the field. */
function fromLocalInput(value: string): number | null {
  if (value.trim() === "") return null
  const ms = new Date(value).getTime()
  return Number.isNaN(ms) ? Number.NaN : ms
}

const orNull = (value: string) => (value.trim() === "" ? null : value.trim())

function intOrNaN(value: string): number {
  const text = value.trim()
  return text === "" ? Number.NaN : Number(text)
}

function nullableInt(value: string): number | null {
  const text = value.trim()
  if (text === "") return null
  const parsed = Number(text)
  return Number.isInteger(parsed) ? parsed : Number.NaN
}

export function toValues(promotion: PromotionDetail): PromotionFormValues {
  return {
    name: promotion.name,
    couponCode: promotion.couponCode ?? "",
    startsAt: toLocalInput(promotion.startsAt),
    endsAt: toLocalInput(promotion.endsAt),
    priority: String(promotion.priority),
    usageLimit: promotion.usageLimit === null ? "" : String(promotion.usageLimit),
    perCustomerLimit: promotion.perCustomerLimit === null ? "" : String(promotion.perCustomerLimit),
    enabled: promotion.enabled,
    stackable: promotion.stackable,
    applyToContract: promotion.applyToContract,
    conditions: promotion.conditions.map((rule) =>
      ruleToForm(rule.code, rule.args, CONDITION_DEFS),
    ),
    actions: promotion.actions.map((rule) => ruleToForm(rule.code, rule.args, ACTION_DEFS)),
    channelIds: [...promotion.channelIds],
  }
}

type Patch = {
  name: string
  startsAt: number | null
  endsAt: number | null
  enabled: boolean
  priority: number
  couponCode: string | null
  usageLimit: number | null
  perCustomerLimit: number | null
  conditions: { code: string; args: Record<string, unknown> }[]
  actions: { code: string; args: Record<string, unknown> }[]
  stackable: boolean
  applyToContract: boolean
}

function checkLimit(raw: string, key: "usageLimit" | "perCustomerLimit", errors: FieldErrors) {
  if (raw.trim() === "") return
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 0) {
    errors[key] = "Enter a whole number of 0 or more."
  }
}

function checkDate(raw: string, key: "startsAt" | "endsAt", errors: FieldErrors) {
  if (raw.trim() === "") return
  if (Number.isNaN(fromLocalInput(raw))) errors[key] = "Enter a valid date and time."
}

/**
 * Mirrors the contract's `promotionCreateInputSchema`/`promotionUpdateInputSchema` rules locally.
 * The contract package does not re-export the promotion schemas, and the API still validates.
 */
function validateValues(
  values: PromotionFormValues,
  conditions: ReturnType<typeof parseRules>,
  actions: ReturnType<typeof parseRules>,
  errors: FieldErrors,
) {
  const name = values.name.trim()
  if (name === "") errors.name = "Name is required."
  else if (name.length > 200) errors.name = "Name must be at most 200 characters."
  if (values.couponCode.trim().length > 100) {
    errors.couponCode = "Coupon code must be at most 100 characters."
  }
  checkDate(values.startsAt, "startsAt", errors)
  checkDate(values.endsAt, "endsAt", errors)
  if (!Number.isInteger(Number(values.priority.trim()))) {
    errors.priority = "Priority must be a whole number."
  }
  checkLimit(values.usageLimit, "usageLimit", errors)
  checkLimit(values.perCustomerLimit, "perCustomerLimit", errors)
  if (conditions.errors.length > 0) errors.conditions = conditions.errors[0]
  if (actions.errors.length > 0) errors.actions = actions.errors[0]
  if (values.conditions.length > 50) errors.conditions = "At most 50 conditions."
  if (values.actions.length > 50) errors.actions = "At most 50 actions."
}

function toPatch(
  values: PromotionFormValues,
  conditions: ReturnType<typeof parseRules>["rules"],
  actions: ReturnType<typeof parseRules>["rules"],
): Patch {
  return {
    name: values.name.trim(),
    startsAt: fromLocalInput(values.startsAt),
    endsAt: fromLocalInput(values.endsAt),
    enabled: values.enabled,
    priority: intOrNaN(values.priority),
    couponCode: orNull(values.couponCode),
    usageLimit: nullableInt(values.usageLimit),
    perCustomerLimit: nullableInt(values.perCustomerLimit),
    conditions,
    actions,
    stackable: values.stackable,
    applyToContract: values.applyToContract,
  }
}

/** Builds and validates a create payload; errors are keyed to form fields. */
export function buildCreate(values: PromotionFormValues): {
  input: CreateInput
  errors: FieldErrors
} {
  const errors: FieldErrors = {}
  const conditions = parseRules(values.conditions, CONDITION_DEFS)
  const actions = parseRules(values.actions, ACTION_DEFS)
  validateValues(values, conditions, actions, errors)
  const input: CreateInput = {
    ...toPatch(values, conditions.rules, actions.rules),
    name: values.name.trim(),
  }
  return { input, errors }
}

/** Builds and validates an update payload against the version the user loaded. */
export function buildUpdate(
  base: PromotionDetail,
  values: PromotionFormValues,
): { input: UpdateInput; errors: FieldErrors } {
  const errors: FieldErrors = {}
  const conditions = parseRules(values.conditions, CONDITION_DEFS)
  const actions = parseRules(values.actions, ACTION_DEFS)
  validateValues(values, conditions, actions, errors)
  const input: UpdateInput = {
    publicId: base.publicId,
    version: base.version,
    patch: toPatch(values, conditions.rules, actions.rules),
  }
  return { input, errors }
}

/** Order-insensitive comparison: `setChannels` replaces the whole set. */
export function sameChannels(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false
  const set = new Set(right)
  return left.every((id) => set.has(id))
}
