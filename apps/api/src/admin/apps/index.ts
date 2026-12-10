import { contract } from "@openmers/contract"
import {
  appByPublicId,
  appSessionIssuer,
  installPrivateApp,
  listApps,
  resumeWebhooks,
  signAppSessionJwt,
  uninstallApp,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { appView } from "./view"

const list = fromContract(contract.admin.apps.list)
const install = fromContract(contract.admin.apps.installPrivate)
const remove = fromContract(contract.admin.apps.uninstall)
const token = fromContract(contract.admin.apps.sessionToken)
const resume = fromContract(contract.admin.apps.resumeWebhooks)

/** Admin apps (`/rpc/admin/apps/*`): installations, one-time tokens and webhook suspension. */
export const appsRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json({ items: (await listApps(c.var.rpc.ctx.platform)).map(appView) }, 200),
  )
  .post("/installPrivate", install.guard, install.input, async (c) => {
    const adminUserId = c.var.rpc.admin?.id
    if (adminUserId === undefined) throw new ORPCError("UNAUTHENTICATED")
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
    if (adminPublicId === undefined) throw new ORPCError("UNAUTHENTICATED")
    const app = await appByPublicId(c.var.rpc.ctx.platform, c.req.valid("json").id)
    if (!app) throw new ORPCError("NOT_FOUND", { message: "uygulama kurulu değil" })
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
    if (adminUserId === undefined) throw new ORPCError("UNAUTHENTICATED")
    const ok = await uninstallApp(
      c.var.rpc.ctx.platform,
      { publicId: c.req.valid("json").id, adminUserId },
      c.var.rpc.ctx.now,
    )
    if (!ok) throw new ORPCError("NOT_FOUND", { message: "uygulama kurulu değil" })
    return c.json({ ok: true as const }, 200)
  })
  .post("/resumeWebhooks", resume.guard, resume.input, async (c) => {
    const adminUserId = c.var.rpc.admin?.id
    if (adminUserId === undefined) throw new ORPCError("UNAUTHENTICATED")
    const ok = await resumeWebhooks(
      c.var.rpc.ctx.platform,
      { publicId: c.req.valid("json").id, adminUserId },
      c.var.rpc.ctx.now,
    )
    if (!ok) throw new ORPCError("NOT_FOUND", { message: "askıda webhook aboneliği yok" })
    return c.json({ ok: true as const }, 200)
  })
