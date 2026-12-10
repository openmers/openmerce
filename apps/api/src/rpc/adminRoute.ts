import { zValidator } from "@hono/zod-validator"
import {
  type AdminAccess,
  type AgentToolMeta,
  type AnyProcedure,
  getAdminAccess,
  getAgentTool,
  type Procedure,
} from "@openmers/contract"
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

/** Validator hook: a failure answers the `BAD_REQUEST` 400 with the failing fields. */
export function invalidInput(result: ValidationResult, c: Context) {
  if (result.success) return
  const issues = result.error.issues.map(({ path, message }) => ({ path, message }))
  return c.json({ code: "BAD_REQUEST", message: "Input validation failed", data: { issues } }, 400)
}

/** JSON body validator; a failure answers the `BAD_REQUEST` 400 with the failing fields. */
export function jsonInput<T extends ZodType>(schema: T) {
  return zValidator("json", schema, invalidInput)
}

/**
 * The contract is the single declaration: access, agent meta and input schema are read from the
 * contract procedure, so the Hono route and the agent see the same one.
 */
export function fromContract<I extends ZodType>(procedure: Procedure<I, ZodType | undefined>) {
  const access = getAdminAccess(procedure)
  if (!access) throw new Error("admin contract procedure without access meta")
  const input = procedure.inputSchema
  const agentTool = getAgentTool(procedure)
  return { guard: requirePermission(access, { agentTool, input }), input: jsonInput(input) }
}

/** Guard-only bridge for a contract procedure with no input (`list`, `status`, `permissions`). */
export function guardOf(procedure: AnyProcedure) {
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
