import type { AddressFormModel, AddressRowModel } from "./accountAddresses"

// Props for the address list and edit pages. Templates print a prebuilt model and never read the API.

type CommonProps = {
  lang: string
  defaultLang: string
  canonicalPath: string
  title: string
  description: string
  accountPath: string
  addressesPath: string
  signInPath: string
  statusMessage: string | null
  errorMessage: string | null
}

export type AccountAddressesListProps = CommonProps & {
  version: number
  rows: AddressRowModel[]
  form: AddressFormModel
}

export type AccountAddressEditProps = CommonProps & {
  id: string
  version: number
  form: AddressFormModel
}

export type AccountAddressesResult =
  | { response: Response }
  | { view: "missing"; lang: string; defaultLang: string }
  | { view: "list"; props: AccountAddressesListProps }
  | { view: "edit"; props: AccountAddressEditProps }
