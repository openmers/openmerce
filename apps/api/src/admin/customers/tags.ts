import { contract } from "@openmers/contract"
import {
  addCustomerTag,
  bulkTagCustomers,
  listAdminCustomerTags,
  removeCustomerTag,
  renameCustomerTag,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { adminCtx } from "../commerceCtx"

const add = fromContract(contract.admin.customers.tags.add)
const remove = fromContract(contract.admin.customers.tags.remove)
const list = fromContract(contract.admin.customers.tags.list)
const rename = fromContract(contract.admin.customers.tags.rename)
const bulk = fromContract(contract.admin.customers.tags.bulk)

/** Admin customer tags (`/rpc/admin/customers/tags/*`): thin handlers over `core`. */
export const tagsRoutes = new Hono<RpcEnv>()
  .post("/add", add.guard, add.input, async (c) => {
    const input = c.req.valid("json")
    const { ctx } = await adminCtx(c.var.rpc)
    const { added } = await addCustomerTag(ctx, {
      customerPublicId: input.customerId,
      tag: input.tag,
    })
    return c.json({ ok: true as const, added }, 200)
  })
  .post("/remove", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    const { ctx } = await adminCtx(c.var.rpc)
    const { removed } = await removeCustomerTag(ctx, {
      customerPublicId: input.customerId,
      tag: input.tag,
    })
    return c.json({ ok: true as const, removed }, 200)
  })
  .post("/list", list.guard, list.input, async (c) => {
    const { ctx } = await adminCtx(c.var.rpc)
    return c.json({ items: await listAdminCustomerTags(ctx.platform, ctx.channelId) }, 200)
  })
  .post("/rename", rename.guard, rename.input, async (c) => {
    const input = c.req.valid("json")
    const { ctx } = await adminCtx(c.var.rpc)
    return c.json(await renameCustomerTag(ctx, { from: input.from, to: input.to }), 200)
  })
  .post("/bulk", bulk.guard, bulk.input, async (c) => {
    const { ctx } = await adminCtx(c.var.rpc)
    return c.json(await bulkTagCustomers(ctx, c.req.valid("json")), 200)
  })
