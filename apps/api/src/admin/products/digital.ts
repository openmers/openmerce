import { contract } from "@openmers/contract"
import { attachDigitalAsset, listDigitalAssets, removeDigitalAsset } from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess } from "../accessScope"

const procedures = contract.admin.products.digital
const list = fromContract(procedures.list)
const attach = fromContract(procedures.attach)
const remove = fromContract(procedures.remove)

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
    await assertRecordAccess(c.var.rpc, procedures.attach, "variants", input.variantId)
    const { version } = await attachDigitalAsset(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, version }, 200)
  })
  .post("/remove", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, procedures.remove, "variants", input.variantId)
    await removeDigitalAsset(c.var.rpc.ctx, input)
    return c.json({ ok: true as const }, 200)
  })
