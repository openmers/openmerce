import type { contract } from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"
import {
  type CalcForm,
  calculatorToForm,
  emptyCalculatorArgs,
  findCalculator,
  parseCalculatorArgs,
} from "./shippingCalculators"

type Client = ContractRouterClient<typeof contract>
export type ShippingMethodDetail = Awaited<ReturnType<Client["admin"]["shippingMethods"]["get"]>>
export type ShippingMethodListItem = Awaited<
  ReturnType<Client["admin"]["shippingMethods"]["list"]>
>["items"][number]
export type CreateInput = Parameters<Client["admin"]["shippingMethods"]["create"]>[0]
export type UpdateInput = Parameters<Client["admin"]["shippingMethods"]["update"]>[0]

export type ShippingFormValues = {
  name: string
  /** Zone `public_id`; empty means everywhere. */
  zoneId: string
  taxCategoryCode: string
  /** Pickup location `public_id`; empty means not pickup. */
  pickupLocationId: string
  calculatorCode: string
  calculator: CalcForm
  channelIds: string[]
}

export type ShippingField =
  | "name"
  | "zoneId"
  | "taxCategoryCode"
  | "pickupLocationId"
  | "calculator"
  | "channelIds"
export type FieldErrors = Partial<Record<ShippingField | "form", string>>

const defaultCalculator = findCalculator("flat")

export const emptyShipping: ShippingFormValues = {
  name: "",
  zoneId: "",
  taxCategoryCode: "standard",
  pickupLocationId: "",
  calculatorCode: "flat",
  calculator: defaultCalculator ? emptyCalculatorArgs(defaultCalculator) : {},
  channelIds: [],
}

export function toValues(method: ShippingMethodDetail): ShippingFormValues {
  return {
    name: method.name,
    zoneId: method.zoneId ?? "",
    taxCategoryCode: method.taxCategoryCode,
    pickupLocationId: method.pickupLocationId ?? "",
    calculatorCode: method.calculatorCode,
    calculator: calculatorToForm(method.calculatorCode, method.calculatorArgs),
    channelIds: [...method.channelIds],
  }
}

const orNull = (value: string) => (value.trim() === "" ? null : value.trim())

function checkPublicId(raw: string, key: ShippingField, errors: FieldErrors) {
  const value = raw.trim()
  if (value !== "" && value.length > 64) {
    errors[key] = "Must be at most 64 characters."
  }
}

/** Validates the form against the contract's shipping method schemas (the API validates again). */
function validate(values: ShippingFormValues, errors: FieldErrors) {
  const name = values.name.trim()
  if (name === "") errors.name = "Name is required."
  else if (name.length > 200) errors.name = "Name must be at most 200 characters."
  const taxCategoryCode = values.taxCategoryCode.trim()
  if (taxCategoryCode === "") errors.taxCategoryCode = "Tax category is required."
  else if (taxCategoryCode.length > 100) {
    errors.taxCategoryCode = "Tax category must be at most 100 characters."
  }
  checkPublicId(values.zoneId, "zoneId", errors)
  checkPublicId(values.pickupLocationId, "pickupLocationId", errors)
}

/** Parses the selected calculator; its error is keyed to the calculator section. */
function calculatorArgs(values: ShippingFormValues, errors: FieldErrors): Record<string, unknown> {
  const def = findCalculator(values.calculatorCode)
  if (!def) {
    errors.calculator = "Choose a calculator."
    return {}
  }
  const parsed = parseCalculatorArgs(def, values.calculator)
  if (parsed.error) errors.calculator = parsed.error
  return parsed.args ?? {}
}

function toPatch(values: ShippingFormValues, args: Record<string, unknown>) {
  return {
    name: values.name.trim(),
    zoneId: orNull(values.zoneId),
    calculatorCode: values.calculatorCode,
    calculatorArgs: args,
    taxCategoryCode: values.taxCategoryCode.trim(),
    pickupLocationId: orNull(values.pickupLocationId),
  }
}

/** Builds and validates a create payload; errors are keyed to form fields. */
export function buildCreate(values: ShippingFormValues): {
  input: CreateInput
  errors: FieldErrors
} {
  const errors: FieldErrors = {}
  validate(values, errors)
  const args = calculatorArgs(values, errors)
  return { input: toPatch(values, args), errors }
}

/** Builds and validates an update patch; checker fields are intentionally never sent. */
export function buildUpdate(
  base: ShippingMethodDetail,
  values: ShippingFormValues,
): { input: UpdateInput; errors: FieldErrors } {
  const errors: FieldErrors = {}
  validate(values, errors)
  const args = calculatorArgs(values, errors)
  return {
    input: { publicId: base.publicId, patch: toPatch(values, args) },
    errors,
  }
}
