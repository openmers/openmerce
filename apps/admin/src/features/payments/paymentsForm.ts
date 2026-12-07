import type { contract } from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"
import {
  emptyHandlerArgs,
  findHandler,
  type HandlerForm,
  handlerToForm,
  parseHandlerArgs,
} from "./paymentHandlers"

type Client = ContractRouterClient<typeof contract>
export type PaymentMethodDetail = Awaited<ReturnType<Client["admin"]["paymentMethods"]["get"]>>
export type PaymentMethodListItem = Awaited<
  ReturnType<Client["admin"]["paymentMethods"]["list"]>
>["items"][number]
export type CreateInput = Parameters<Client["admin"]["paymentMethods"]["create"]>[0]
export type UpdateInput = Parameters<Client["admin"]["paymentMethods"]["update"]>[0]

export type PaymentFormValues = {
  /** Externally visible identity; entered on create, read-only on edit. */
  code: string
  name: string
  position: string
  enabled: boolean
  handlerCode: string
  handler: HandlerForm
  channelIds: string[]
}

export type PaymentField = "code" | "name" | "position" | "handler" | "channelIds"
export type FieldErrors = Partial<Record<PaymentField | "form", string>>

const defaultHandler = findHandler("bankTransfer")

/** A new method starts disabled; the user has to enable it explicitly. */
export const emptyPayment: PaymentFormValues = {
  code: "",
  name: "",
  position: "",
  enabled: false,
  handlerCode: "bankTransfer",
  handler: defaultHandler ? emptyHandlerArgs(defaultHandler) : {},
  channelIds: [],
}

export function toValues(method: PaymentMethodDetail): PaymentFormValues {
  return {
    code: method.code,
    name: method.name,
    position: String(method.position),
    enabled: method.enabled,
    handlerCode: method.handlerCode,
    handler: handlerToForm(method.handlerCode, method.handlerArgs),
    channelIds: [...method.channelIds],
  }
}

/** Optional non-negative integer; an empty input is omitted, never coerced to 0. */
function parsePosition(raw: string): { value?: number; error?: string } {
  const text = raw.trim()
  if (text === "") return {}
  const value = Number(text)
  if (!Number.isInteger(value) || value < 0) return { error: "invalid" }
  return { value }
}

function validate(values: PaymentFormValues, isCreate: boolean, errors: FieldErrors) {
  if (isCreate) {
    const code = values.code.trim()
    if (code === "") errors.code = "Code is required."
    else if (code.length > 64) errors.code = "Code must be at most 64 characters."
    else if (code === "new") errors.code = "The code `new` is reserved."
  }
  const name = values.name.trim()
  if (name === "") errors.name = "Name is required."
  else if (name.length > 200) errors.name = "Name must be at most 200 characters."
  if (parsePosition(values.position).error) {
    errors.position = "Position must be a whole number of 0 or more."
  }
}

/** Parses the selected handler; an unknown stored code is left out of the patch by the caller. */
function handlerArgs(
  values: PaymentFormValues,
  errors: FieldErrors,
): { known: boolean; args: Record<string, unknown> } {
  const def = findHandler(values.handlerCode)
  if (!def) return { known: false, args: {} }
  const parsed = parseHandlerArgs(def, values.handler)
  if (parsed.error) errors.handler = parsed.error
  return { known: true, args: parsed.args ?? {} }
}

function basePatch(values: PaymentFormValues) {
  const position = parsePosition(values.position).value
  return {
    name: values.name.trim(),
    enabled: values.enabled,
    ...(position !== undefined ? { position } : {}),
  }
}

/** Builds and validates a create payload; checker fields are intentionally never sent. */
export function buildCreate(values: PaymentFormValues): {
  input: CreateInput
  errors: FieldErrors
} {
  const errors: FieldErrors = {}
  validate(values, true, errors)
  const handler = handlerArgs(values, errors)
  if (!handler.known) errors.handler = "Choose a handler."
  const position = parsePosition(values.position).value
  return {
    input: {
      code: values.code.trim(),
      name: values.name.trim(),
      enabled: values.enabled,
      ...(position !== undefined ? { position } : {}),
      handlerCode: values.handlerCode,
      handlerArgs: handler.args,
    },
    errors,
  }
}

/**
 * Builds and validates an update patch. A stored handler code that is not a built-in keeps its
 * handler and arguments untouched (neither is sent), and checker fields are never sent.
 */
export function buildUpdate(
  base: PaymentMethodDetail,
  values: PaymentFormValues,
): { input: UpdateInput; errors: FieldErrors } {
  const errors: FieldErrors = {}
  validate(values, false, errors)
  const handler = handlerArgs(values, errors)
  const patch = {
    ...basePatch(values),
    ...(findHandler(values.handlerCode)
      ? { handlerCode: values.handlerCode, handlerArgs: handler.args }
      : {}),
  }
  return { input: { code: base.code, patch }, errors }
}
