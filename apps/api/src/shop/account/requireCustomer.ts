import { RpcError } from "@openmers/contract"
import type { CustomerActor } from "@openmers/core"
import type { ApiContext } from "../../rpc/base"

/** Account endpoints need an `om_s` session; the customer id never comes from input (ownership). */
export function requireCustomer(context: Pick<ApiContext, "customer">): CustomerActor {
  if (!context.customer) throw new RpcError("UNAUTHENTICATED")
  return context.customer
}
