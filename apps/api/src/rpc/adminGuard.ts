import { type AdminAccess, getAdminAccess, RpcError } from "@openmers/contract"
import {
  type AdminActor,
  ANONYMOUS_ACTOR,
  type Ctx,
  type CtxActor,
  getSetupCompletedAt,
  loadAdminActor,
  setupGate,
} from "@openmers/core"
import { forwardSetCookies } from "../auth/cookies"
import type { ApiInitialContext } from "./base"

export type AdminGuardResult = { actor: CtxActor; admin?: AdminActor }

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
 * 3) `om_a` session → `loadAdminActor` (admin + channel permissions; 401 if missing),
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
