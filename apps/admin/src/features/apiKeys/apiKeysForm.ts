import type { ContractClient, contract } from "@openmers/contract"

type Client = ContractClient<typeof contract>
export type ApiKeyListItem = Awaited<ReturnType<Client["admin"]["apiKeys"]["list"]>>[number]
export type ApiKeyCreateInput = Parameters<Client["admin"]["apiKeys"]["create"]>[0]
export type ApiKeyCreateResult = Awaited<ReturnType<Client["admin"]["apiKeys"]["create"]>>

export type ChannelOption = { id: string; code: string }

export type CreateValues = {
  name: string
  permissions: string[]
  channelIds: string[]
  /** `YYYY-MM-DD` from a date input; empty = never expires. */
  expiresOn: string
}

export const emptyCreate: CreateValues = {
  name: "",
  permissions: [],
  channelIds: [],
  expiresOn: "",
}

export type CreateErrors = {
  name?: string
  permissions?: string
  expiresOn?: string
  form?: string
}

export function isRevoked(key: ApiKeyListItem): boolean {
  return key.revokedAt !== null
}

export function isExpired(key: ApiKeyListItem, now = Date.now()): boolean {
  return key.expiresAt !== null && key.expiresAt <= now
}

export function keyStatusLabel(key: ApiKeyListItem, now = Date.now()): string {
  if (isRevoked(key)) return "Revoked"
  return isExpired(key, now) ? "Expired" : "Active"
}

export function keyStatusColor(key: ApiKeyListItem, now = Date.now()): "green" | "red" | "grey" {
  if (isRevoked(key)) return "red"
  return isExpired(key, now) ? "grey" : "green"
}

/** End of the chosen local day, so a key dated today still works until midnight. */
export function expiryOf(expiresOn: string): number {
  return new Date(`${expiresOn}T23:59:59.999`).getTime()
}

export function channelsLabel(
  channelIds: string[] | null,
  channels: ChannelOption[] | undefined,
): string {
  if (!channelIds || channelIds.length === 0) return "All channels"
  return channelIds
    .map((id) => channels?.find((channel) => channel.id === id)?.code ?? id)
    .join(", ")
}

/** Mirrors the contract's create rule; the API still validates permissions and channels. */
export function buildCreate(
  values: CreateValues,
  now = Date.now(),
): {
  input?: ApiKeyCreateInput
  errors: CreateErrors
} {
  const errors: CreateErrors = {}
  const name = values.name.trim()
  if (name.length === 0) errors.name = "Name is required."
  else if (name.length > 100) errors.name = "Use at most 100 characters."
  if (values.permissions.length === 0) errors.permissions = "Select at least one permission."
  const expiresAt = values.expiresOn ? expiryOf(values.expiresOn) : undefined
  if (expiresAt !== undefined && !(expiresAt > now)) errors.expiresOn = "Pick a future date."
  if (Object.keys(errors).length > 0) return { errors }
  return {
    errors,
    input: {
      name,
      permissions: values.permissions,
      channelIds: values.channelIds.length > 0 ? values.channelIds : undefined,
      expiresAt,
    },
  }
}
