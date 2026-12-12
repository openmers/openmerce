import { contract, RpcError } from "@openmers/contract"
import {
  createProduct,
  deleteProduct,
  duplicateProduct,
  getProduct,
  listProducts,
  updateProduct,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { adminScope, assertRecordAccess } from "../accessScope"
import { bulkRoutes } from "./bulk"
import { digitalRoutes } from "./digital"
import { importRoutes } from "./importCsv"
import { variantsRoutes } from "./variants"

const list = fromContract(contract.admin.products.list)
const get = fromContract(contract.admin.products.get)
const create = fromContract(contract.admin.products.create)
const update = fromContract(contract.admin.products.update)
const duplicate = fromContract(contract.admin.products.duplicate)
const remove = fromContract(contract.admin.products.delete)

/**
 * Admin catalog (`/rpc/admin/products/*`): normalized reads scoped to the admin's product policy and
 * draft writes; bulk and variant chains live in their own files.
 */
export const productsRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json(
      await listProducts(c.var.rpc.ctx, {
        ...c.req.valid("json"),
        scope: await adminScope(c.var.rpc, "products"),
      }),
      200,
    ),
  )
  .post("/get", get.guard, get.input, async (c) => {
    const { publicId } = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.products.get, "products", publicId)
    const product = await getProduct(
      c.var.rpc.ctx,
      publicId,
      await adminScope(c.var.rpc, "products"),
    )
    if (!product) throw new RpcError("NOT_FOUND", { message: "ürün bulunamadı" })
    return c.json(product, 200)
  })
  .post("/create", create.guard, create.input, async (c) => {
    const created = await createProduct(c.var.rpc.ctx, c.req.valid("json"))
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/update", update.guard, update.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.products.update, "products", input.publicId)
    const updated = await updateProduct(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, ...updated }, 200)
  })
  .post("/duplicate", duplicate.guard, duplicate.input, async (c) => {
    const { publicId } = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.products.duplicate, "products", publicId)
    const created = await duplicateProduct(c.var.rpc.ctx, { publicId })
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/delete", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.products.delete, "products", input.publicId)
    const deleted = await deleteProduct(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, ...deleted }, 200)
  })
  .route("/variants", variantsRoutes)
  .route("/digital", digitalRoutes)
  .route("/", importRoutes)
  .route("/", bulkRoutes)
