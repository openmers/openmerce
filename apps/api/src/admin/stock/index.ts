import { contract } from "@openmers/contract"
import {
  adjustStock,
  createLocation,
  getStockLevels,
  linkLocationToChannel,
  listLocations,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess } from "../accessScope"

const locationsList = fromContract(contract.admin.stock.locations.list)
const locationsCreate = fromContract(contract.admin.stock.locations.create)
const levelsGet = fromContract(contract.admin.stock.levels.get)
const levelsAdjust = fromContract(contract.admin.stock.levels.adjust)

/** Admin stock (`/rpc/admin/stock/*`): warehouse list/create and variant stock reads/writes. */
export const stockRoutes = new Hono<RpcEnv>()
  .post("/locations/list", locationsList.guard, locationsList.input, async (c) =>
    c.json(await listLocations(c.var.rpc.ctx), 200),
  )
  .post("/locations/create", locationsCreate.guard, locationsCreate.input, async (c) => {
    const { channelPriority, ...location } = c.req.valid("json")
    const created = await createLocation(c.var.rpc.ctx, location)
    if (channelPriority !== undefined) {
      await linkLocationToChannel(c.var.rpc.ctx, {
        locationPublicId: created.publicId,
        priority: channelPriority,
      })
    }
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/levels/get", levelsGet.guard, levelsGet.input, async (c) =>
    c.json(await getStockLevels(c.var.rpc.ctx, c.req.valid("json").variantPublicId), 200),
  )
  .post("/levels/adjust", levelsAdjust.guard, levelsAdjust.input, async (c) => {
    const input = c.req.valid("json")
    const context = c.var.rpc
    const procedure = contract.admin.stock.levels.adjust
    await assertRecordAccess(context, procedure, "variants", input.variantPublicId)
    await assertRecordAccess(context, procedure, "locations", input.locationPublicId)
    await adjustStock(context.ctx, input)
    return c.json({ ok: true as const }, 200)
  })
