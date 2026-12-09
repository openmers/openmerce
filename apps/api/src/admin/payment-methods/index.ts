import { contract } from "@openmers/contract"
import {
  createPaymentMethod,
  deletePaymentMethod,
  getPaymentMethod,
  listPaymentMethods,
  setPaymentMethodChannels,
  updatePaymentMethod,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess } from "../accessScope"

const list = fromContract(contract.admin.paymentMethods.list)
const get = fromContract(contract.admin.paymentMethods.get)
const create = fromContract(contract.admin.paymentMethods.create)
const update = fromContract(contract.admin.paymentMethods.update)
const remove = fromContract(contract.admin.paymentMethods.delete)
const setChannels = fromContract(contract.admin.paymentMethods.setChannels)

/** Admin payment methods (`/rpc/admin/paymentMethods/*`): thin handlers over `core`. */
export const paymentMethodsRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json(await listPaymentMethods(c.var.rpc.ctx, c.req.valid("json")), 200),
  )
  .post("/get", get.guard, get.input, async (c) => {
    const { code } = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.paymentMethods.get, "paymentMethods", code)
    const method = await getPaymentMethod(c.var.rpc.ctx, code)
    if (!method) throw new ORPCError("NOT_FOUND", { message: "payment method not found" })
    return c.json(method, 200)
  })
  .post("/create", create.guard, create.input, async (c) => {
    const created = await createPaymentMethod(c.var.rpc.ctx, c.req.valid("json"))
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/update", update.guard, update.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.paymentMethods.update,
      "paymentMethods",
      input.code,
    )
    const updated = await updatePaymentMethod(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...updated }, 200)
  })
  .post("/delete", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.paymentMethods.delete,
      "paymentMethods",
      input.code,
    )
    const deleted = await deletePaymentMethod(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...deleted }, 200)
  })
  .post("/setChannels", setChannels.guard, setChannels.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.paymentMethods.setChannels,
      "paymentMethods",
      input.code,
      input.channelIds,
    )
    const result = await setPaymentMethodChannels(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...result }, 200)
  })
