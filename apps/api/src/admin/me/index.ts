import { contract } from "@openmers/contract"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

/** Admin session (`POST /rpc/admin/me`): the signed-in admin, sorted permissions and channel timezone. */
export const meRoutes = new Hono<RpcEnv>().post("/me", guardOf(contract.admin.me), (c) => {
  const { admin } = c.var.rpc
  // The guard fills the actor for "session" access; reaching here empty is a gate bug.
  if (!admin) throw new ORPCError("UNAUTHENTICATED")
  return c.json(
    {
      admin: { id: admin.publicId, name: admin.name, email: admin.email },
      permissions: [...admin.permissions].sort(),
      timezone: c.var.rpc.ctx.channel.timezone,
    },
    200,
  )
})
