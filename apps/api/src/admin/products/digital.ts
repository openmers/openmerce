import { contract } from "@openmers/contract"
import {
  attachDigitalAsset,
  auditStatement,
  type CtxActor,
  listDigitalAssets,
  removeDigitalAsset,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess } from "../accessScope"

const procedures = contract.admin.products.digital
const list = fromContract(procedures.list)
const attach = fromContract(procedures.attach)
const remove = fromContract(procedures.remove)

/** Core `digital` has no audit dependency; the admin surface writes the entry like other routes. */
const auditActor = (actor: CtxActor) =>
  actor.type === "admin" || actor.type === "app" || actor.type === "apiKey"
    ? { type: actor.type, id: actor.id }
    : { type: "system" as const }

/**
 * Digital variant files (`/rpc/admin/products/digital/*`): link private library files to a variant.
 * Downloads are served only by the entitlement-checked `shop/downloads/claim`.
 */
export const digitalRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, procedures.list, "variants", input.variantId)
    return c.json({ items: await listDigitalAssets(c.var.rpc.ctx, input) }, 200)
  })
  .post("/attach", attach.guard, attach.input, async (c) => {
    const input = c.req.valid("json")
    const { ctx } = c.var.rpc
    await assertRecordAccess(c.var.rpc, procedures.attach, "variants", input.variantId)
    const { version } = await attachDigitalAsset(ctx, input)
    await ctx.platform.atomic([
      auditStatement(
        ctx.platform.db,
        {
          actor: auditActor(ctx.actor),
          action: "products:write",
          entityType: "product_variant",
          entityPublicId: input.variantId,
          channelId: ctx.channel.id,
          after: { mediaId: input.mediaId, label: input.label, version },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
    ])
    return c.json({ ok: true as const, version }, 200)
  })
  .post("/remove", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    const { ctx } = c.var.rpc
    await assertRecordAccess(c.var.rpc, procedures.remove, "variants", input.variantId)
    await removeDigitalAsset(ctx, input)
    await ctx.platform.atomic([
      auditStatement(
        ctx.platform.db,
        {
          actor: auditActor(ctx.actor),
          action: "products:write",
          entityType: "product_variant",
          entityPublicId: input.variantId,
          channelId: ctx.channel.id,
          before: { mediaId: input.mediaId },
          requestId: ctx.requestId,
        },
        ctx.now,
      ),
    ])
    return c.json({ ok: true as const }, 200)
  })
