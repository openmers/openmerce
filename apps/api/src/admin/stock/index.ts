import { contract } from "@openmers/contract"
import {
  adjustStock,
  createLocation,
  getStockLevels,
  importStockCsv,
  linkLocationToChannel,
  listLocations,
  listStockLevels,
  resolveStockSettings,
  updateStockSettings,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess, recordDenial } from "../accessScope"

const settingsGet = guardOf(contract.admin.stock.settings.get)
const settingsUpdate = fromContract(contract.admin.stock.settings.update)
const locationsList = fromContract(contract.admin.stock.locations.list)
const locationsCreate = fromContract(contract.admin.stock.locations.create)
const levelsList = fromContract(contract.admin.stock.levels.list)
const levelsGet = fromContract(contract.admin.stock.levels.get)
const levelsAdjust = fromContract(contract.admin.stock.levels.adjust)
const levelsImportCsv = fromContract(contract.admin.stock.levels.importCsv)

/** Admin stock (`/rpc/admin/stock/*`): warehouse list/create and variant stock reads/writes. */
export const stockRoutes = new Hono<RpcEnv>()
  .post("/settings/get", settingsGet, async (c) =>
    c.json(await resolveStockSettings(c.var.rpc.platform.db, c.var.rpc.ctx.channel.id), 200),
  )
  .post("/settings/update", settingsUpdate.guard, settingsUpdate.input, async (c) =>
    c.json(await updateStockSettings(c.var.rpc.ctx, c.req.valid("json")), 200),
  )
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
  .post("/levels/list", levelsList.guard, levelsList.input, async (c) =>
    c.json(await listStockLevels(c.var.rpc.ctx, c.req.valid("json")), 200),
  )
  .post("/levels/get", levelsGet.guard, levelsGet.input, async (c) => {
    const { variantPublicId } = c.req.valid("json")
    const procedure = contract.admin.stock.levels.get
    await assertRecordAccess(c.var.rpc, procedure, "variants", variantPublicId)
    return c.json(await getStockLevels(c.var.rpc.ctx, variantPublicId), 200)
  })
  .post("/levels/adjust", levelsAdjust.guard, levelsAdjust.input, async (c) => {
    const input = c.req.valid("json")
    const context = c.var.rpc
    const procedure = contract.admin.stock.levels.adjust
    await assertRecordAccess(context, procedure, "variants", input.variantPublicId)
    await assertRecordAccess(context, procedure, "locations", input.locationPublicId)
    await adjustStock(context.ctx, input)
    return c.json({ ok: true as const }, 200)
  })
  .post("/levels/importCsv", levelsImportCsv.guard, levelsImportCsv.input, async (c) => {
    const context = c.var.rpc
    const procedure = contract.admin.stock.levels.importCsv
    const mayWrite = async (variantPublicId: string, locationPublicId: string) =>
      !(await recordDenial(context, procedure, "variants", variantPublicId)) &&
      !(await recordDenial(context, procedure, "locations", locationPublicId))
    return c.json(await importStockCsv(context.ctx, c.req.valid("json").csv, mayWrite), 200)
  })
