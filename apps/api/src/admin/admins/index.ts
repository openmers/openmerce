import { assignRole, getAdmin, listAdmins, setAdminStatus, unassignRole } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { accessCtx } from "./ctx"

const a = base.admin.admins

/** Admin users router: same shape as `contract.admin.admins`. */
export const adminsRouter = {
  list: a.list.handler(({ context }) => listAdmins(context.ctx.platform)),
  get: a.get.handler(async ({ input, context }) => {
    const admin = await getAdmin(context.ctx.platform, input.publicId)
    if (!admin) throw new ORPCError("NOT_FOUND", { message: "admin not found" })
    return admin
  }),
  assign: a.assign.handler(async ({ input, context }) => {
    await assignRole(accessCtx(context), input)
    return { ok: true as const }
  }),
  unassign: a.unassign.handler(async ({ input, context }) => {
    await unassignRole(accessCtx(context), input)
    return { ok: true as const }
  }),
  setStatus: a.setStatus.handler(async ({ input, context }) => {
    await setAdminStatus(accessCtx(context), input)
    return { ok: true as const }
  }),
}
