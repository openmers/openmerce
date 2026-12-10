import { type AdminAccess, getAdminAccess, RpcError } from "@openmers/contract"
import {
  type AdminActor,
  ANONYMOUS_ACTOR,
  authenticateApiKey,
  type Ctx,
  type CtxActor,
  getSetupCompletedAt,
  loadAdminActor,
  type RoleAssignment,
  resolvePermissions,
  setupGate,
} from "@openmers/core"
import { forwardSetCookies } from "../auth/cookies"
import type { ApiInitialContext } from "./base"

/** A machine key behind the request: its grants (for record/channel checks) and its issuer. */
export type ApiKeyGrant = { id: number; createdByAdminId: number; assignments: RoleAssignment[] }

export type AdminGuardResult = { actor: CtxActor; admin?: AdminActor; apiKey?: ApiKeyGrant }

/**
 * Permissions a machine key never exercises, whatever it carries: people, roles, keys, the agent and
 * app installs stay with a signed-in admin. `session` access is refused to keys as well.
 */
const SESSION_ONLY_PERMISSIONS = new Set([
  "admins:read",
  "admins:write",
  "roles:read",
  "roles:write",
  "apiKeys:read",
  "apiKeys:write",
  "agent:use",
  "apps:write",
])

/**
 * `Authorization: Bearer <machine key>`: the key alone authenticates (no cookie fallback), limited to
 * its own permissions in its own channels, further capped by what its issuer currently holds.
 * Unknown, malformed, revoked or expired keys answer 401; a missing
 * permission, another channel or a session-only route answers 403.
 */
async function apiKeyGuard(
  context: GuardInput["context"],
  ctx: Ctx,
  access: AdminAccess,
  authorization: string,
): Promise<AdminGuardResult> {
  const bearer = /^Bearer +(\S+) *$/i.exec(authorization)?.[1]
  const key = bearer ? await authenticateApiKey(context.platform, bearer, ctx.now) : null
  if (!key) throw new RpcError("UNAUTHENTICATED")
  if (access === "session" || SESSION_ONLY_PERMISSIONS.has(access)) {
    throw new RpcError("FORBIDDEN")
  }
  const assignments: RoleAssignment[] = key.assignments.map((a) => ({
    ...a,
    permissions: a.permissions.filter((p) => !SESSION_ONLY_PERMISSIONS.has(p)),
  }))
  const held = resolvePermissions(assignments, ctx.channel.id)
  if (!held.has(access)) throw new RpcError("FORBIDDEN")
  return {
    actor: { type: "apiKey", id: key.id, permissions: held },
    apiKey: { id: key.id, createdByAdminId: key.createdByAdminId, assignments },
  }
}

type GuardInput = {
  context: Pick<ApiInitialContext, "platform" | "adminAuth" | "reqHeaders" | "resHeaders" | "https">
  ctx: Ctx
  /** Router path; the first element is `admin`. */
  path: readonly string[]
  /** The route's contract procedure (or any `{ access }`); missing access is closed. */
  procedure: { access?: AdminAccess }
}

/**
 * The single gate of the Admin surface (from the route's context middleware, once per request):
 * 1) setup gate (`setupGate`), 2) the procedure's access (closed if missing, 403),
 * 3) `om_a` session → `loadAdminActor` (admin + channel permissions; 401 if missing), or a machine
 *    key when an `Authorization` header is present (`apiKeyGuard`),
 * 4) 403 if the actor lacks the permission in the meta.
 */
export async function requirePermission(input: GuardInput): Promise<AdminGuardResult> {
  const { context, ctx } = input
  const gate = setupGate({
    surface: "admin",
    procedure: input.path.slice(1).join("."),
    setupCompletedAt: await getSetupCompletedAt(context.platform),
  })
  if (!gate.allow) throw new RpcError(gate.reason)

  const access = getAdminAccess(input.procedure)
  if (!access) throw new RpcError("FORBIDDEN")
  if (access === "public") return { actor: { ...ANONYMOUS_ACTOR, permissions: new Set() } }

  const authorization = context.reqHeaders.get("authorization")
  if (authorization !== null) return apiKeyGuard(context, ctx, access, authorization)

  const result = await context.adminAuth.api.getSession({
    headers: context.reqHeaders,
    returnHeaders: true,
  })
  // Sliding session: if the expiry was extended, the renewed cookie is carried onto the response.
  forwardSetCookies(result.headers, context.resHeaders, context.https)
  const session = result.response
  if (!session) throw new RpcError("UNAUTHENTICATED")

  const admin = await loadAdminActor(context.platform, {
    adminUserId: Number(session.user.id),
    sessionVersion: Number(session.session.sessionVersion),
    channelId: ctx.channel.id,
  })
  if (!admin) throw new RpcError("UNAUTHENTICATED")
  if (access !== "session" && !admin.permissions.has(access)) throw new RpcError("FORBIDDEN")
  return { actor: { type: "admin", id: admin.id, permissions: admin.permissions }, admin }
}
