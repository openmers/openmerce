import { contract } from "@openmers/contract"
import { CatalogError, createProduct, deleteProduct, upsertMany } from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { recordDenial } from "../accessScope"

const createMany = fromContract(contract.admin.products.createMany)
const upsert = fromContract(contract.admin.products.upsertMany)
const removeMany = fromContract(contract.admin.products.deleteMany)

/**
 * Admin product bulk routes (`/rpc/admin/products/*Many`): one entry per item, a bad entry reports its
 * code and the rest still commit. Split from `index.ts` to keep each chain short.
 */
export const bulkRoutes = new Hono<RpcEnv>()
  .post("/createMany", createMany.guard, createMany.input, async (c) => {
    const results = []
    for (const [index, item] of c.req.valid("json").items.entries()) {
      try {
        const created = await createProduct(c.var.rpc.ctx, item)
        results.push({ ok: true as const, index, value: { ok: true as const, ...created } })
      } catch (error) {
        if (!(error instanceof CatalogError)) throw error
        results.push({ ok: false as const, index, code: error.code, message: error.message })
      }
    }
    return c.json(results, 200)
  })
  .post("/upsertMany", upsert.guard, upsert.input, async (c) => {
    const results = await upsertMany(
      c.var.rpc.ctx,
      c.req.valid("json").items,
      async (publicId) =>
        !(await recordDenial(c.var.rpc, contract.admin.products.upsertMany, "products", publicId)),
    )
    return c.json(
      results.map((result) =>
        result.ok
          ? {
              ok: true as const,
              index: result.index,
              value: {
                status: result.status,
                publicId: result.publicId,
                version: result.version,
              },
            }
          : {
              ok: false as const,
              index: result.index,
              code: result.code,
              message: result.message,
            },
      ),
      200,
    )
  })
  .post("/deleteMany", removeMany.guard, removeMany.input, async (c) => {
    const results = []
    for (const [index, item] of c.req.valid("json").items.entries()) {
      const denial = await recordDenial(
        c.var.rpc,
        contract.admin.products.deleteMany,
        "products",
        item.publicId,
      )
      if (denial) {
        results.push({ ok: false as const, index, code: denial })
        continue
      }
      try {
        const deleted = await deleteProduct(c.var.rpc.ctx, item)
        results.push({ ok: true as const, index, value: { ok: true as const, ...deleted } })
      } catch (error) {
        if (!(error instanceof CatalogError)) throw error
        results.push({ ok: false as const, index, code: error.code, message: error.message })
      }
    }
    return c.json(results, 200)
  })
