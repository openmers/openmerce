import type { Platform } from "../../../platform"
import { loadScopedCustomer, type ScopedCustomer } from "../admin/scope"
import { CustomerNoteError } from "./types"

/** Internal customer id; unknown or outside the active channel is `NOT_FOUND`. */
export async function resolveCustomer(
  platform: Pick<Platform, "batch">,
  input: { customerPublicId: string; channelId: number },
): Promise<ScopedCustomer> {
  const customer = await loadScopedCustomer(platform, input)
  if (!customer) throw new CustomerNoteError("NOT_FOUND", "customer not found")
  return customer
}

/** Anonymized customers keep their row but must not receive notes. */
export function assertWritable(customer: ScopedCustomer): void {
  if (customer.state === "anonymized") {
    throw new CustomerNoteError("CONFLICT", "customer is anonymized")
  }
}
