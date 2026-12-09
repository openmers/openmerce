import { contract } from "@openmers/contract"
import { deleteMenu, getMenu, listMenus, setMenu } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

const list = fromContract(contract.admin.menus.list)
const get = fromContract(contract.admin.menus.get)
const set = fromContract(contract.admin.menus.set)
const remove = fromContract(contract.admin.menus.delete)

/** Admin menus (`/rpc/admin/menus/*`): thin handlers over `core`, scoped to the current channel. */
export const menusRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json(await listMenus(c.var.rpc.ctx, c.req.valid("json")), 200),
  )
  .post("/get", get.guard, get.input, async (c) => {
    const menu = await getMenu(c.var.rpc.ctx, c.req.valid("json").handle)
    if (!menu) throw new ORPCError("NOT_FOUND", { message: "menu not found" })
    return c.json(menu, 200)
  })
  .post("/set", set.guard, set.input, async (c) => {
    const result = await setMenu(c.var.rpc.ctx, c.req.valid("json"))
    return c.json({ ok: true as const, ...result }, 200)
  })
  .post("/delete", remove.guard, remove.input, async (c) => {
    const result = await deleteMenu(c.var.rpc.ctx, c.req.valid("json").handle)
    return c.json({ ok: true as const, ...result }, 200)
  })
