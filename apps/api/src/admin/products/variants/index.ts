import { contract } from "@openmers/contract"
import { addVariant, changeUnitFactor, removeVariant, updateVariant } from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../../rpc/adminRoute"
import type { RpcEnv } from "../../../rpc/context"
import { assertRecordAccess } from "../../accessScope"

const create = fromContract(contract.admin.products.variants.create)
const update = fromContract(contract.admin.products.variants.update)
const remove = fromContract(contract.admin.products.variants.remove)
const changeFactor = fromContract(contract.admin.products.variants.changeUnitFactor)

/**
 * Admin product variants (`/rpc/admin/products/variants/*`): add, patch, delete or change the unit
 * factor of one variant.
 */
export const variantsRoutes = new Hono<RpcEnv>()
  .post("/create", create.guard, create.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.products.variants.create,
      "products",
      input.productPublicId,
    )
    const created = await addVariant(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/update", update.guard, update.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.products.variants.update,
      "variants",
      input.publicId,
    )
    const updated = await updateVariant(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, ...updated }, 200)
  })
  .post("/remove", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.products.variants.remove,
      "variants",
      input.publicId,
    )
    const removed = await removeVariant(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, ...removed }, 200)
  })
  .post("/changeUnitFactor", changeFactor.guard, changeFactor.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.products.variants.changeUnitFactor,
      "variants",
      input.variantId,
    )
    await changeUnitFactor(c.var.rpc.ctx, {
      variantPublicId: input.variantId,
      unitFactor: input.unitFactor,
    })
    return c.json({ ok: true as const }, 200)
  })
