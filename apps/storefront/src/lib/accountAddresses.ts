import { accountAddressPath } from "./accountRoutes"
import type { ShopClient } from "./api"
import { ownValue } from "./ownValue"

// Presentation model, form parsing and redirect messages for the JS-free address book. No I/O and no
// Astro, so the field rules and the list/edit models are unit-tested without a request.

type AddressItem = Awaited<ReturnType<ShopClient["account"]["addresses"]["list"]>>["items"][number]

/** The `shopAddressInput` shape; optional fields are `null` when the form leaves them empty. */
export type AddressInput = {
  label: string | null
  firstName: string | null
  lastName: string | null
  company: string | null
  addressLine1: string
  addressLine2: string | null
  city: string
  region: string | null
  district: string | null
  postalCode: string | null
  country: string
  phone: string | null
  taxId: string | null
  taxIdType: string | null
}

/** Editable string fields, in the order the templates render them. */
export const ADDRESS_FORM_FIELDS = [
  "label",
  "firstName",
  "lastName",
  "company",
  "addressLine1",
  "addressLine2",
  "city",
  "region",
  "district",
  "postalCode",
  "country",
  "phone",
  "taxId",
  "taxIdType",
] as const

export type AddressFormField = (typeof ADDRESS_FORM_FIELDS)[number]
export type AddressFormModel = Record<AddressFormField, string>

const OPTIONAL_FIELDS = [
  "label",
  "firstName",
  "lastName",
  "company",
  "addressLine2",
  "region",
  "district",
  "postalCode",
  "phone",
  "taxId",
  "taxIdType",
] as const

function field(formData: FormData, name: string): string {
  const value = formData.get(name)
  return typeof value === "string" ? value.trim() : ""
}

/** Reads the address inputs; required fields must be non-empty and the country exactly two letters. */
export function parseAddressForm(
  formData: FormData,
): { ok: true; address: AddressInput } | { ok: false; error: "invalid" } {
  const addressLine1 = field(formData, "addressLine1")
  const city = field(formData, "city")
  const country = field(formData, "country").toUpperCase()
  if (!addressLine1 || !city || !/^[A-Z]{2}$/.test(country)) return { ok: false, error: "invalid" }
  const address = { addressLine1, city, country } as AddressInput
  for (const key of OPTIONAL_FIELDS) {
    const value = field(formData, key)
    address[key] = value.length > 0 ? value : null
  }
  return { ok: true, address }
}

/** Non-negative integer from a hidden `version` field; anything else is rejected before a write. */
export function parseVersion(formData: FormData): number | undefined {
  const raw = field(formData, "version")
  return /^\d+$/.test(raw) ? Number(raw) : undefined
}

export function isChecked(formData: FormData, name: string): boolean {
  return formData.get(name) !== null
}

export function emptyAddressForm(): AddressFormModel {
  const form = {} as AddressFormModel
  for (const key of ADDRESS_FORM_FIELDS) form[key] = ""
  return form
}

/** One address → the prefilled edit/add form; a `null` address gives the empty form. */
export function toAddressFormModel(item: AddressItem | null): AddressFormModel {
  const form = emptyAddressForm()
  if (!item) return form
  for (const key of ADDRESS_FORM_FIELDS) form[key] = item[key] ?? ""
  return form
}

export type AddressRowModel = {
  id: string
  editPath: string
  title: string
  lines: string[]
  isDefaultShipping: boolean
  isDefaultBilling: boolean
}

function addressLines(item: AddressItem): string[] {
  const cityLine = [item.postalCode, item.city, item.region, item.district]
    .filter((part): part is string => Boolean(part))
    .join(", ")
  return [
    item.company,
    item.addressLine1,
    item.addressLine2,
    cityLine,
    item.country,
    item.phone,
  ].filter((line): line is string => Boolean(line && line.trim().length > 0))
}

export function toAddressRows(
  items: AddressItem[],
  lang: string,
  defaultLang: string,
): AddressRowModel[] {
  return items.map((item) => {
    const name = [item.firstName, item.lastName].filter(Boolean).join(" ").trim()
    return {
      id: item.id,
      editPath: accountAddressPath(lang, defaultLang, item.id),
      title: item.label || name || item.addressLine1,
      lines: addressLines(item),
      isDefaultShipping: item.isDefaultShipping,
      isDefaultBilling: item.isDefaultBilling,
    }
  })
}

const STATUS_MESSAGES: Record<string, string> = {
  created: "Address added.",
  updated: "Address saved.",
  deleted: "Address deleted.",
  default_set: "Default address updated.",
}

const ERROR_MESSAGES: Record<string, string> = {
  invalid: "Check the address fields and try again.",
  stale: "This address changed elsewhere. Review the page and try again.",
  request_failed: "Something went wrong. Please try again in a moment.",
}

export function addressStatusMessage(code: string | null): string | null {
  if (!code) return null
  return ownValue(STATUS_MESSAGES, code) ?? null
}

export function addressErrorMessage(code: string | null): string | null {
  if (!code) return null
  return ownValue(ERROR_MESSAGES, code) ?? "Something went wrong. Please try again in a moment."
}
