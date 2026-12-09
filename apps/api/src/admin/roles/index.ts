import { contract } from "@openmers/contract"
import {
  allPermissions,
  createRole,
  deleteRole,
  getRole,
  listRoles,
  setRolePermissions,
  updateRole,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { accessCtx } from "../admins/ctx"

const get = fromContract(contract.admin.roles.get)
const create = fromContract(contract.admin.roles.create)
const update = fromContract(contract.admin.roles.update)
const remove = fromContract(contract.admin.roles.delete)
const setPermissions = fromContract(contract.admin.roles.setPermissions)

/** Admin roles (`/rpc/admin/roles/*`): channel-agnostic permission sets over `core`. */
export const rolesRoutes = new Hono<RpcEnv>()
  .post("/list", guardOf(contract.admin.roles.list), async (c) =>
    c.json(await listRoles(c.var.rpc.ctx.platform), 200),
  )
  .post("/get", get.guard, get.input, async (c) => {
    const role = await getRole(c.var.rpc.ctx.platform, c.req.valid("json").publicId)
    if (!role) throw new ORPCError("NOT_FOUND", { message: "role not found" })
    return c.json(role, 200)
  })
  .post("/permissions", guardOf(contract.admin.roles.permissions), (c) =>
    c.json([...allPermissions()].sort(), 200),
  )
  .post("/create", create.guard, create.input, async (c) =>
    c.json(
      { ok: true as const, ...(await createRole(accessCtx(c.var.rpc), c.req.valid("json"))) },
      200,
    ),
  )
  .post("/update", update.guard, update.input, async (c) =>
    c.json(
      { ok: true as const, ...(await updateRole(accessCtx(c.var.rpc), c.req.valid("json"))) },
      200,
    ),
  )
  .post("/delete", remove.guard, remove.input, async (c) =>
    c.json(
      { ok: true as const, ...(await deleteRole(accessCtx(c.var.rpc), c.req.valid("json"))) },
      200,
    ),
  )
  .post("/setPermissions", setPermissions.guard, setPermissions.input, async (c) =>
    c.json(
      {
        ok: true as const,
        ...(await setRolePermissions(accessCtx(c.var.rpc), c.req.valid("json"))),
      },
      200,
    ),
  )
