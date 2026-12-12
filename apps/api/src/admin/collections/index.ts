import { contract, RpcError } from "@openmers/contract"
import {
  addCollectionProducts,
  createCollection,
  deleteCollection,
  duplicateCollection,
  getCollection,
  listCollections,
  moveCollection,
  removeCollectionProducts,
  setCollectionChannels,
  setCollectionProducts,
  updateCollection,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess } from "../accessScope"

const list = fromContract(contract.admin.collections.list)
const get = fromContract(contract.admin.collections.get)
const create = fromContract(contract.admin.collections.create)
const update = fromContract(contract.admin.collections.update)
const duplicate = fromContract(contract.admin.collections.duplicate)
const remove = fromContract(contract.admin.collections.delete)
const move = fromContract(contract.admin.collections.move)
const setChannels = fromContract(contract.admin.collections.setChannels)
const setProducts = fromContract(contract.admin.collections.setProducts)
const addProducts = fromContract(contract.admin.collections.addProducts)
const removeProducts = fromContract(contract.admin.collections.removeProducts)

/** Admin collections (`/rpc/admin/collections/*`): thin handlers over `core`, scoped to the current channel. */
export const collectionsRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json(await listCollections(c.var.rpc.ctx, c.req.valid("json")), 200),
  )
  .post("/get", get.guard, get.input, async (c) => {
    const { publicId } = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.collections.get, "collections", publicId)
    const collection = await getCollection(c.var.rpc.ctx, publicId)
    if (!collection) throw new RpcError("NOT_FOUND", { message: "collection not found" })
    return c.json(collection, 200)
  })
  .post("/create", create.guard, create.input, async (c) => {
    const input = c.req.valid("json")
    if (input.parentId) {
      await assertRecordAccess(
        c.var.rpc,
        contract.admin.collections.create,
        "collections",
        input.parentId,
      )
    }
    const created = await createCollection(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/update", update.guard, update.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.collections.update,
      "collections",
      input.publicId,
    )
    const updated = await updateCollection(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...updated }, 200)
  })
  .post("/duplicate", duplicate.guard, duplicate.input, async (c) => {
    const { publicId } = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.collections.duplicate,
      "collections",
      publicId,
    )
    const created = await duplicateCollection(c.var.rpc.ctx, { publicId })
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/delete", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.collections.delete,
      "collections",
      input.publicId,
    )
    const deleted = await deleteCollection(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...deleted }, 200)
  })
  .post("/move", move.guard, move.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.collections.move,
      "collections",
      input.publicId,
    )
    if (input.parentId) {
      await assertRecordAccess(
        c.var.rpc,
        contract.admin.collections.move,
        "collections",
        input.parentId,
      )
    }
    const moved = await moveCollection(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...moved }, 200)
  })
  .post("/setChannels", setChannels.guard, setChannels.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.collections.setChannels,
      "collections",
      input.publicId,
      input.channelIds,
    )
    const result = await setCollectionChannels(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...result }, 200)
  })
  .post("/setProducts", setProducts.guard, setProducts.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.collections.setProducts,
      "collections",
      input.publicId,
    )
    const result = await setCollectionProducts(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...result }, 200)
  })
  .post("/addProducts", addProducts.guard, addProducts.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.collections.addProducts,
      "collections",
      input.publicId,
    )
    const result = await addCollectionProducts(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...result }, 200)
  })
  .post("/removeProducts", removeProducts.guard, removeProducts.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.collections.removeProducts,
      "collections",
      input.publicId,
    )
    const result = await removeCollectionProducts(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...result }, 200)
  })
