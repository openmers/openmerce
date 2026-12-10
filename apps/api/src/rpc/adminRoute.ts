import { zValidator } from "@hono/zod-validator"
import {
  type AdminAccess,
  type AgentToolMeta,
  getAdminAccess,
  getAgentTool,
} from "@openmers/contract"
import type { AnySchema, ErrorMap, ProcedureContract } from "@orpc/server"
import type { Context, Hono } from "hono"
import type { ZodType } from "zod"
import { adminContext } from "./context"

/** What an Admin RPC route declares: its access level, and optionally its agent tool exposure. */
export type AdminRouteMeta = { access: AdminAccess; agentTool?: AgentToolMeta; input?: ZodType }

const META = Symbol("adminRoute")

type Tagged = { [META]?: AdminRouteMeta }

/**
 * The only way into an Admin RPC route: builds the request context behind the access check and tags
 * the middleware so `adminRouteMetas` can list the route. An Admin route without it fails the
 * closed-by-default test in `rpc.test.ts`.
 */
export function requirePermission(access: AdminAccess, extra: Omit<AdminRouteMeta, "access"> = {}) {
  return Object.assign(adminContext(access), { [META]: { access, ...extra } })
}

type ValidationResult =
  | { success: true }
  | { success: false; error: { issues: readonly { path: PropertyKey[]; message: string }[] } }

/** Validator hook: a failure answers the oRPC-shaped 400 with the failing fields. */
export function invalidInput(result: ValidationResult, c: Context) {
  if (result.success) return
  const issues = result.error.issues.map(({ path, message }) => ({ path, message }))
  return c.json({ code: "BAD_REQUEST", message: "Input validation failed", data: { issues } }, 400)
}

/** JSON body validator; a failure answers the oRPC-shaped 400 with the failing fields. */
export function jsonInput<T extends ZodType>(schema: T) {
  return zValidator("json", schema, invalidInput)
}

type InputOf<P> =
  P extends ProcedureContract<infer I extends ZodType, AnySchema, ErrorMap> ? I : never

/**
 * Bridge while the contract is still the agent tool source: access, agent meta and input schema are
 * read from the contract procedure, so the Hono route and the agent see one declaration.
 */
export function fromContract<P extends ProcedureContract<ZodType, AnySchema, ErrorMap>>(
  procedure: P,
) {
  const access = getAdminAccess(procedure as never)
  if (!access) throw new Error("admin contract procedure without access meta")
  const input = procedure["~orpc"].inputSchemas?.at(-1) as InputOf<P>
  const agentTool = getAgentTool(procedure as never)
  return { guard: requirePermission(access, { agentTool, input }), input: jsonInput(input) }
}

type MetaProcedure = { "~orpc": { meta: Record<PropertyKey, unknown> } }

/** Guard-only bridge for a contract procedure with no input (`list`, `status`, `permissions`). */
export function guardOf(procedure: MetaProcedure) {
  const access = getAdminAccess(procedure)
  if (!access) throw new Error("admin contract procedure without access meta")
  return requirePermission(access, { agentTool: getAgentTool(procedure) })
}

/** Access meta of every Admin route of `app`, keyed by `METHOD path` (full path, e.g. `/admin/menus/list`). */
export function adminRouteMetas(app: Pick<Hono, "routes">): Map<string, AdminRouteMeta> {
  const out = new Map<string, AdminRouteMeta>()
  for (const route of app.routes) {
    const meta = (route.handler as Tagged)[META]
    if (meta) out.set(`${route.method} ${route.path}`, meta)
  }
  return out
}
