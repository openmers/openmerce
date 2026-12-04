import { channelUpdateInputSchema, type contract } from "@openmers/contract"
import type { ContractRouterClient } from "@orpc/contract"

type Client = ContractRouterClient<typeof contract>
export type ChannelDetail = Awaited<ReturnType<Client["admin"]["channels"]["get"]>>
export type UpdateInput = Parameters<Client["admin"]["channels"]["update"]>[0]

/** Form state: lists are edited as comma-separated text. */
export type ChannelFormValues = {
  defaultCurrency: string
  currencies: string
  defaultLang: string
  langs: string
  timezone: string
}
export type ChannelField = keyof ChannelFormValues
export type FieldErrors = Partial<Record<ChannelField | "form", string>>

export function toValues(channel: ChannelDetail): ChannelFormValues {
  return {
    defaultCurrency: channel.defaultCurrency,
    currencies: channel.currencies.join(", "),
    defaultLang: channel.defaultLang,
    langs: channel.langs.join(", "),
    timezone: channel.timezone,
  }
}

const list = (text: string, upper: boolean) =>
  text
    .split(",")
    .map((item) => (upper ? item.trim().toUpperCase() : item.trim().toLowerCase()))
    .filter(Boolean)

export function toUpdateInput(channel: ChannelDetail, values: ChannelFormValues): UpdateInput {
  return {
    id: channel.id,
    version: channel.version,
    defaultCurrency: values.defaultCurrency.trim().toUpperCase(),
    currencies: list(values.currencies, true),
    defaultLang: values.defaultLang.trim().toLowerCase(),
    langs: list(values.langs, false),
    timezone: values.timezone.trim(),
  }
}

/** Contract rules plus the cross-field rule the API enforces: defaults must be in their lists. */
export function validate(input: UpdateInput): FieldErrors {
  const errors: FieldErrors = {}
  const parsed = channelUpdateInputSchema.safeParse(input)
  for (const issue of parsed.success ? [] : parsed.error.issues) {
    const field = issue.path[0]
    if (typeof field === "string" && field in input) {
      errors[field as ChannelField] ??= "This value is invalid."
    }
  }
  if (!errors.defaultCurrency && !input.currencies.includes(input.defaultCurrency)) {
    errors.defaultCurrency = "Must be one of the currencies."
  }
  if (!errors.defaultLang && !input.langs.includes(input.defaultLang)) {
    errors.defaultLang = "Must be one of the languages."
  }
  return errors
}
