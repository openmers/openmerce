import { type Platform, upsertCheckoutCustomer } from "@openmers/core"

export type SeedCustomerInput = {
  email: string
  channelId: number
  firstName?: string | null
  lastName?: string | null
  phone?: string | null
  locale?: string | null
}

/** Test seed for `customers`: the same guest-row upsert checkout uses, so normalization matches. */
export async function createCustomer(p: Platform, input: SeedCustomerInput, now = Date.now()) {
  return upsertCheckoutCustomer({ platform: p, now, requestId: "req_seed" }, input)
}
