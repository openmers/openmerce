import { accessPolicies, adminRoleAssignments } from "@openmers/db"
import { and, eq, inArray, or, type SQL, sql } from "drizzle-orm"
import type { Db } from "../../../platform"
import { allowAllScope, type CompiledScope, compilePolicy } from "./compilePolicy"
import type { PolicyResource } from "./scopeFields"

/** The session admin a scope is loaded for; only the internal id is needed. */
export type ScopeAdmin = { id: number }

/**
 * 06-guvenlik-ve-yetki.md "Kayıt düzeyi erişim politikaları": reads every active policy that
 * applies to the admin (their own rows plus their roles' rows) for one resource and ANDs them, so
 * a stricter policy is never widened by another. Only "no policy at all" yields `allowAllScope`;
 * a stored condition that does not compile fails closed (deny), never open.
 */
export async function loadScope(
  db: Db,
  admin: ScopeAdmin,
  resource: PolicyResource,
): Promise<CompiledScope> {
  const assignments = await db
    .select({ roleId: adminRoleAssignments.roleId })
    .from(adminRoleAssignments)
    .where(eq(adminRoleAssignments.adminUserId, admin.id))
  const roleIds = [...new Set(assignments.map((row) => row.roleId))]
  const target = roleIds.length
    ? or(eq(accessPolicies.adminId, admin.id), inArray(accessPolicies.roleId, roleIds))
    : eq(accessPolicies.adminId, admin.id)
  const rows = await db
    .select({ condition: accessPolicies.condition })
    .from(accessPolicies)
    .where(and(eq(accessPolicies.resource, resource), eq(accessPolicies.active, true), target))
  if (rows.length === 0) return allowAllScope()
  return combine(
    resource,
    rows.map((row) => row.condition),
  )
}

/** Compiles each stored condition and ANDs them; one bad or empty condition denies the whole scope. */
function combine(resource: PolicyResource, conditions: unknown[]): CompiledScope {
  const wheres: SQL[] = []
  const fields = new Set<string>()
  for (const condition of conditions) {
    let compiled: CompiledScope
    try {
      compiled = compilePolicy(resource, condition)
    } catch {
      return deny(resource, "invalid_condition")
    }
    if (compiled.kind === "deny") return deny(resource, compiled.reason)
    if (compiled.kind === "allowAll") continue
    wheres.push(compiled.where)
    for (const field of compiled.fields) fields.add(field)
  }
  if (wheres.length === 0) return deny(resource, "invalid_condition")
  return {
    kind: "condition",
    resource,
    where: wheres.length === 1 ? (wheres[0] as SQL) : (and(...wheres) as SQL),
    fields: [...fields],
  }
}

function deny(
  resource: PolicyResource,
  reason: "empty_condition" | "invalid_condition",
): CompiledScope {
  return { kind: "deny", resource, where: sql`0 = 1`, reason }
}
