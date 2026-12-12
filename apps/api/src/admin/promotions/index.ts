import { contract, RpcError } from "@openmers/contract"
import {
  createPromotion,
  deletePromotion,
  duplicatePromotion,
  getPromotion,
  listPromotions,
  setPromotionChannels,
  updatePromotion,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess } from "../accessScope"

const list = fromContract(contract.admin.promotions.list)
const get = fromContract(contract.admin.promotions.get)
const create = fromContract(contract.admin.promotions.create)
const update = fromContract(contract.admin.promotions.update)
const duplicate = fromContract(contract.admin.promotions.duplicate)
const remove = fromContract(contract.admin.promotions.delete)
const setChannels = fromContract(contract.admin.promotions.setChannels)

/** Admin promotions (`/rpc/admin/promotions/*`): thin handlers over `core`, scoped to the current channel. */
export const promotionsRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json(await listPromotions(c.var.rpc.ctx, c.req.valid("json")), 200),
  )
  .post("/get", get.guard, get.input, async (c) => {
    const { publicId } = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.promotions.get, "promotions", publicId)
    const promotion = await getPromotion(c.var.rpc.ctx, publicId)
    if (!promotion) throw new RpcError("NOT_FOUND", { message: "promotion not found" })
    return c.json(promotion, 200)
  })
  .post("/create", create.guard, create.input, async (c) => {
    const created = await createPromotion(c.var.rpc.ctx, c.req.valid("json"))
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/update", update.guard, update.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.promotions.update,
      "promotions",
      input.publicId,
    )
    const updated = await updatePromotion(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...updated }, 200)
  })
  .post("/duplicate", duplicate.guard, duplicate.input, async (c) => {
    const { publicId } = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.promotions.duplicate, "promotions", publicId)
    const created = await duplicatePromotion(c.var.rpc.ctx, { publicId })
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/delete", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.promotions.delete,
      "promotions",
      input.publicId,
    )
    const deleted = await deletePromotion(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...deleted }, 200)
  })
  .post("/setChannels", setChannels.guard, setChannels.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.promotions.setChannels,
      "promotions",
      input.publicId,
      input.channelIds,
    )
    const result = await setPromotionChannels(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...result }, 200)
  })
