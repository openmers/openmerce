import { contract } from "@openmers/contract"
import { backupStatus, readSystemStatus } from "@openmers/core"
import { Hono } from "hono"
import apiPackage from "../../../package.json"
import { guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

/**
 * Admin system (`/rpc/admin/system/*`): app version, migration bookkeeping, outbox counts and server
 * time. The package version is inlined at build time; nothing from the environment leaves here.
 */
export const systemRoutes = new Hono<RpcEnv>().post(
  "/status",
  guardOf(contract.admin.system.status),
  async (c) => {
    const result = await readSystemStatus(c.var.rpc.ctx.platform, c.var.rpc.migrationFiles)
    return c.json(
      {
        version: apiPackage.version,
        migrations: result.migrations,
        outbox: result.outbox,
        backup: backupStatus(typeof process === "undefined" ? {} : process.env),
        time: c.var.rpc.ctx.now,
      },
      200,
    )
  },
)
