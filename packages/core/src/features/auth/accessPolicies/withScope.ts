import { and, SQL, type Table } from "drizzle-orm"
import type { CompiledScope } from "./compilePolicy"
import { AccessPolicyError } from "./errors"
import { SCOPE_FIELDS } from "./scopeFields"

// 06-guvenlik-ve-yetki.md "Uygulama (tek yer)": every list, detail, search and export query runs
// through `withScope`; the query layer cannot forget the policy because a missing or foreign scope
// throws instead of returning unscoped rows. Detail endpoints map a missing row to 404 as before.

export type ScopeTarget<TTable extends Table> = {
  table: TTable
  /** The endpoint's own filters (cursor, channel, search term). They are AND-ed with the scope. */
  where?: SQL | undefined
}

export type ScopedQuery<TTable extends Table> = {
  table: TTable
  /** Undefined only for an explicit allow-all scope with no endpoint filters. */
  where?: SQL | undefined
}

/**
 * The single entry point for scoped queries. Pass `allowAllScope()` when the admin has no policy for
 * the resource; pass the result of `compilePolicy()` otherwise. A policy compiled for another
 * resource — or any value that is not a compiled scope — is rejected rather than widened.
 */
export function withScope<TTable extends Table>(
  scope: CompiledScope | null | undefined,
  target: ScopeTarget<TTable>,
): ScopedQuery<TTable> {
  const compiled = assertCompiled(scope)
  if (compiled.kind === "allowAll") return { table: target.table, where: target.where }
  const resource = SCOPE_FIELDS[compiled.resource]
  if (!resource || resource.table !== target.table) {
    throw new AccessPolicyError(
      "SCOPE_MISMATCH",
      `scope for ${compiled.resource} cannot run on this table`,
      { resource: compiled.resource },
    )
  }
  return {
    table: target.table,
    where: target.where ? and(target.where, compiled.where) : compiled.where,
  }
}

/** Structural check: a serialized or hand-built object is not a compiled scope. */
function assertCompiled(scope: CompiledScope | null | undefined): CompiledScope {
  if (!scope || typeof scope !== "object") throw required()
  const kind = (scope as { kind?: unknown }).kind
  if (kind === "allowAll") return { kind: "allowAll" }
  if (kind !== "deny" && kind !== "condition") throw required()
  const where = (scope as { where?: unknown }).where
  if (!(where instanceof SQL)) throw required()
  return scope
}

function required(): AccessPolicyError {
  return new AccessPolicyError("SCOPE_REQUIRED", "query ran without a compiled access policy scope")
}
