import { type CompiledScope, loadScope, type PolicyResource } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import type { ApiContext } from "../orpc/base"

/**
 * The signed-in admin's record-level scope for one resource. The root middleware sets `admin` for
 * every non-public Admin procedure; reaching here without it is a gate bug, not an anonymous read.
 */
export async function adminScope(
  context: Pick<ApiContext, "admin" | "platform">,
  resource: PolicyResource,
): Promise<CompiledScope> {
  if (!context.admin) throw new ORPCError("UNAUTHENTICATED")
  return loadScope(context.platform.db, context.admin, resource)
}
