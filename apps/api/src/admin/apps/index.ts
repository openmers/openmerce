import { contract, RpcError } from "@openmers/contract"
import {
  appByPublicId,
  appSessionIssuer,
  canGrant,
  installPrivateApp,
  isPermission,
  listApps,
  resumeWebhooks,
  signAppSessionJwt,
  uninstallApp,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { ApiContext } from "../../rpc/base"
import type { RpcEnv } from "../../rpc/context"
import { appView } from "./view"

const list = fromContract(contract.admin.apps.list)
const install = fromContract(contract.admin.apps.installPrivate)
const remove = fromContract(contract.admin.apps.uninstall)
const token = fromContract(contract.admin.apps.sessionToken)
const resume = fromContract(contract.admin.apps.resumeWebhooks)

/**
 * An installed app is global and its webhooks see every channel, so managing apps needs `apps:write`
 * on all channels (a `null`-channel assignment) plus every permission handed to the app, as for API keys.
 */
function assertGlobalAppsWrite(rpc: ApiContext, permissions: readonly string[] = []): void {
  const assignments = rpc.admin?.assignments ?? []
  const granted = permissions.filter((p) => isPermission(p))
  if (!canGrant(assignments, granted, null, "apps:write")) throw new RpcError("FORBIDDEN")
}

/** Admin apps (`/rpc/admin/apps/*`): installations, one-time tokens and webhook suspension. */
export const appsRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json({ items: (await listApps(c.var.rpc.ctx.platform)).map(appView) }, 200),
  )
  .post("/installPrivate", install.guard, install.input, async (c) => {
    const adminUserId = c.var.rpc.admin?.id
    if (adminUserId === undefined) throw new RpcError("FORBIDDEN")
    assertGlobalAppsWrite(c.var.rpc, c.req.valid("json").permissions)
    const {
      app,
      token: appToken,
      webhookSecret,
    } = await installPrivateApp(
      c.var.rpc.ctx.platform,
      {
        name: c.req.valid("json").name,
        permissions: c.req.valid("json").permissions,
        webhooks: c.req.valid("json").webhooks,
        installedByAdminId: adminUserId,
        allowPrivateWebhooks: c.var.rpc.webhookAllowPrivate,
      },
      c.var.rpc.ctx.now,
    )
    return c.json({ app: appView(app), token: appToken, webhookSecret }, 200)
  })
  .post("/sessionToken", token.guard, token.input, async (c) => {
    const adminPublicId = c.var.rpc.admin?.publicId
    if (adminPublicId === undefined) throw new RpcError("FORBIDDEN")
    const app = await appByPublicId(c.var.rpc.ctx.platform, c.req.valid("json").id)
    if (!app) throw new RpcError("NOT_FOUND", { message: "uygulama kurulu değil" })
    const issuer = appSessionIssuer({
      publicUrl: c.var.rpc.publicUrl,
      channel: c.var.rpc.ctx.channel,
    })
    const { token: jwt, expiresAt } = await signAppSessionJwt(c.var.rpc.ctx.platform, {
      issuer,
      appPublicId: app.publicId,
      adminPublicId,
      now: c.var.rpc.ctx.now,
    })
    return c.json({ token: jwt, expiresAt }, 200)
  })
  .post("/uninstall", remove.guard, remove.input, async (c) => {
    const adminUserId = c.var.rpc.admin?.id
    if (adminUserId === undefined) throw new RpcError("FORBIDDEN")
    assertGlobalAppsWrite(c.var.rpc)
    const ok = await uninstallApp(
      c.var.rpc.ctx.platform,
      { publicId: c.req.valid("json").id, adminUserId },
      c.var.rpc.ctx.now,
    )
    if (!ok) throw new RpcError("NOT_FOUND", { message: "uygulama kurulu değil" })
    return c.json({ ok: true as const }, 200)
  })
  .post("/resumeWebhooks", resume.guard, resume.input, async (c) => {
    const adminUserId = c.var.rpc.admin?.id
    if (adminUserId === undefined) throw new RpcError("FORBIDDEN")
    assertGlobalAppsWrite(c.var.rpc)
    const ok = await resumeWebhooks(
      c.var.rpc.ctx.platform,
      { publicId: c.req.valid("json").id, adminUserId },
      c.var.rpc.ctx.now,
    )
    if (!ok) throw new RpcError("NOT_FOUND", { message: "askıda webhook aboneliği yok" })
    return c.json({ ok: true as const }, 200)
  })
