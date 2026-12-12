import { contract, RpcError } from "@openmers/contract"
import {
  createShippingMethod,
  deleteShippingMethod,
  duplicateShippingMethod,
  getShippingMethod,
  listShippingMethods,
  setShippingMethodChannels,
  updateShippingMethod,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess } from "../accessScope"

const list = fromContract(contract.admin.shippingMethods.list)
const get = fromContract(contract.admin.shippingMethods.get)
const create = fromContract(contract.admin.shippingMethods.create)
const update = fromContract(contract.admin.shippingMethods.update)
const duplicate = fromContract(contract.admin.shippingMethods.duplicate)
const remove = fromContract(contract.admin.shippingMethods.delete)
const setChannels = fromContract(contract.admin.shippingMethods.setChannels)

/** Admin shipping methods (`/rpc/admin/shippingMethods/*`): thin handlers over `core`. */
export const shippingMethodsRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json(await listShippingMethods(c.var.rpc.ctx, c.req.valid("json")), 200),
  )
  .post("/get", get.guard, get.input, async (c) => {
    const { publicId } = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.shippingMethods.get,
      "shippingMethods",
      publicId,
    )
    const method = await getShippingMethod(c.var.rpc.ctx, publicId)
    if (!method) throw new RpcError("NOT_FOUND", { message: "shipping method not found" })
    return c.json(method, 200)
  })
  .post("/create", create.guard, create.input, async (c) => {
    const input = c.req.valid("json")
    const created = await createShippingMethod(c.var.rpc.ctx, {
      ...input,
      calculatorArgs: input.calculatorArgs ?? {},
    })
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/update", update.guard, update.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.shippingMethods.update,
      "shippingMethods",
      input.publicId,
    )
    const updated = await updateShippingMethod(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...updated }, 200)
  })
  .post("/duplicate", duplicate.guard, duplicate.input, async (c) => {
    const { publicId } = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.shippingMethods.duplicate,
      "shippingMethods",
      publicId,
    )
    const created = await duplicateShippingMethod(c.var.rpc.ctx, { publicId })
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/delete", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.shippingMethods.delete,
      "shippingMethods",
      input.publicId,
    )
    const deleted = await deleteShippingMethod(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...deleted }, 200)
  })
  .post("/setChannels", setChannels.guard, setChannels.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.shippingMethods.setChannels,
      "shippingMethods",
      input.publicId,
      input.channelIds,
    )
    const result = await setShippingMethodChannels(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...result }, 200)
  })
