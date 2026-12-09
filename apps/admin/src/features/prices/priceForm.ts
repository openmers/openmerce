import type { contract } from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"

type Client = ContractRouterClient<typeof contract>

export type PriceList = Awaited<ReturnType<Client["admin"]["priceLists"]["list"]>>[number]
export type PriceListType = PriceList["type"]
export type CreatePriceListInput = Parameters<Client["admin"]["priceLists"]["create"]>[0]
export type UpdatePriceListInput = Parameters<Client["admin"]["priceLists"]["update"]>[0]
export type PriceRow = Awaited<ReturnType<Client["admin"]["prices"]["get"]>>[number]
export type PriceSetResult = Awaited<ReturnType<Client["admin"]["prices"]["set"]>>[number]

export const priceListTypes: PriceListType[] = ["base", "sale", "contract"]

export type PriceListValues = {
  name: string
  currency: string
  type: PriceListType
  priority: string
  startsAt: string
  endsAt: string
  includesTax: boolean
}

export type FieldErrors = Partial<Record<keyof PriceListValues | "form", string>>

export const emptyPriceList: PriceListValues = {
  name: "",
  currency: "",
  type: "base",
  priority: "0",
  startsAt: "",
  endsAt: "",
  includesTax: false,
}

/** Epoch ms → the local `datetime-local` value; empty when unset. */
export function toLocalInput(ms: number | null): string {
  if (ms === null) return ""
  const date = new Date(ms)
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** `datetime-local` → epoch ms; NaN marks a broken value so validation can report the field. */
function fromLocalInput(value: string): number | null {
  if (value.trim() === "") return null
  const ms = new Date(value).getTime()
  return Number.isNaN(ms) ? Number.NaN : ms
}

function nullableInt(value: string): number | null {
  const text = value.trim()
  if (text === "") return null
  const parsed = Number(text)
  return Number.isInteger(parsed) ? parsed : Number.NaN
}

export function toValues(list: PriceList): PriceListValues {
  return {
    name: list.name,
    currency: list.currency,
    type: list.type,
    priority: String(list.priority),
    startsAt: toLocalInput(list.startsAt),
    endsAt: toLocalInput(list.endsAt),
    includesTax: list.includesTax,
  }
}

function checkDate(value: string, key: "startsAt" | "endsAt", errors: FieldErrors) {
  if (value.trim() !== "" && Number.isNaN(fromLocalInput(value))) {
    errors[key] = "Enter a valid date and time."
  }
}

/** Mirrors the contract's create/update rules; the API validates again. */
export function validate(values: PriceListValues, errors: FieldErrors) {
  const name = values.name.trim()
  if (name === "") errors.name = "Name is required."
  else if (name.length > 200) errors.name = "Name must be at most 200 characters."
  if (!/^[A-Z]{3}$/.test(values.currency.trim().toUpperCase())) {
    errors.currency = "Use a three-letter currency code, e.g. USD."
  }
  const priority = nullableInt(values.priority)
  if (priority !== null && (Number.isNaN(priority) || priority > 2_147_483_647)) {
    errors.priority = "Enter a whole number."
  }
  checkDate(values.startsAt, "startsAt", errors)
  checkDate(values.endsAt, "endsAt", errors)
}

export function buildCreate(values: PriceListValues): {
  input: CreatePriceListInput
  errors: FieldErrors
} {
  const errors: FieldErrors = {}
  validate(values, errors)
  const priority = nullableInt(values.priority)
  return {
    input: {
      name: values.name.trim(),
      currency: values.currency.trim().toUpperCase(),
      type: values.type,
      priority: priority ?? undefined,
      startsAt: fromLocalInput(values.startsAt),
      endsAt: fromLocalInput(values.endsAt),
      includesTax: values.includesTax,
    },
    errors,
  }
}

/** Update patch: `currency` and `type` are immutable, so they are never sent. */
export function buildUpdate(
  list: PriceList,
  values: PriceListValues,
): { input: UpdatePriceListInput; errors: FieldErrors } {
  const errors: FieldErrors = {}
  validate(values, errors)
  const priority = nullableInt(values.priority)
  return {
    input: {
      publicId: list.publicId,
      patch: {
        name: values.name.trim(),
        priority: priority ?? undefined,
        startsAt: fromLocalInput(values.startsAt),
        endsAt: fromLocalInput(values.endsAt),
        includesTax: values.includesTax,
      },
    },
    errors,
  }
}
