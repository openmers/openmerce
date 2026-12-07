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
import { base } from "../../orpc/base"
import { accessCtx } from "../admins/ctx"

const r = base.admin.roles

/** Admin roles router: same shape as `contract.admin.roles`. */
export const rolesRouter = {
  list: r.list.handler(({ context }) => listRoles(context.ctx.platform)),
  get: r.get.handler(async ({ input, context }) => {
    const role = await getRole(context.ctx.platform, input.publicId)
    if (!role) throw new ORPCError("NOT_FOUND", { message: "role not found" })
    return role
  }),
  permissions: r.permissions.handler(() => [...allPermissions()].sort()),
  create: r.create.handler(async ({ input, context }) => ({
    ok: true as const,
    ...(await createRole(accessCtx(context), input)),
  })),
  update: r.update.handler(async ({ input, context }) => ({
    ok: true as const,
    ...(await updateRole(accessCtx(context), input)),
  })),
  delete: r.delete.handler(async ({ input, context }) => ({
    ok: true as const,
    ...(await deleteRole(accessCtx(context), input)),
  })),
  setPermissions: r.setPermissions.handler(async ({ input, context }) => ({
    ok: true as const,
    ...(await setRolePermissions(accessCtx(context), input)),
  })),
}
