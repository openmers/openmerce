import { contract } from "@openmers/contract"
import { assignRole, getAdmin, listAdmins, setAdminStatus, unassignRole } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { accessCtx } from "./ctx"

const get = fromContract(contract.admin.admins.get)
const assign = fromContract(contract.admin.admins.assign)
const unassign = fromContract(contract.admin.admins.unassign)
const setStatus = fromContract(contract.admin.admins.setStatus)

/** Admin users (`/rpc/admin/admins/*`): role assignment and status changes over `core`. */
export const adminsRoutes = new Hono<RpcEnv>()
  .post("/list", guardOf(contract.admin.admins.list), async (c) =>
    c.json(await listAdmins(c.var.rpc.ctx.platform), 200),
  )
  .post("/get", get.guard, get.input, async (c) => {
    const admin = await getAdmin(c.var.rpc.ctx.platform, c.req.valid("json").publicId)
    if (!admin) throw new ORPCError("NOT_FOUND", { message: "admin not found" })
    return c.json(admin, 200)
  })
  .post("/assign", assign.guard, assign.input, async (c) => {
    await assignRole(accessCtx(c.var.rpc), c.req.valid("json"))
    return c.json({ ok: true as const }, 200)
  })
  .post("/unassign", unassign.guard, unassign.input, async (c) => {
    await unassignRole(accessCtx(c.var.rpc), c.req.valid("json"))
    return c.json({ ok: true as const }, 200)
  })
  .post("/setStatus", setStatus.guard, setStatus.input, async (c) => {
    await setAdminStatus(accessCtx(c.var.rpc), c.req.valid("json"))
    return c.json({ ok: true as const }, 200)
  })
