import { contract } from "@openmers/contract"
import {
  createPriceList,
  deletePriceList,
  duplicatePriceList,
  listPriceLists,
  updatePriceList,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

const list = fromContract(contract.admin.priceLists.list)
const create = fromContract(contract.admin.priceLists.create)
const update = fromContract(contract.admin.priceLists.update)
const duplicate = fromContract(contract.admin.priceLists.duplicate)
const remove = fromContract(contract.admin.priceLists.delete)

/** Admin price lists (`/rpc/admin/priceLists/*`): one `base` list per channel × currency (409). */
export const priceListsRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json(await listPriceLists(c.var.rpc.ctx), 200),
  )
  .post("/create", create.guard, create.input, async (c) =>
    c.json(
      { ok: true as const, ...(await createPriceList(c.var.rpc.ctx, c.req.valid("json"))) },
      200,
    ),
  )
  .post("/update", update.guard, update.input, async (c) =>
    c.json(
      { ok: true as const, ...(await updatePriceList(c.var.rpc.ctx, c.req.valid("json"))) },
      200,
    ),
  )
  .post("/duplicate", duplicate.guard, duplicate.input, async (c) =>
    c.json(
      { ok: true as const, ...(await duplicatePriceList(c.var.rpc.ctx, c.req.valid("json"))) },
      200,
    ),
  )
  .post("/delete", remove.guard, remove.input, async (c) =>
    c.json(
      { ok: true as const, ...(await deletePriceList(c.var.rpc.ctx, c.req.valid("json"))) },
      200,
    ),
  )
