import { backupStatus, readSystemStatus } from "@openmers/core"
import apiPackage from "../../../package.json"
import { base } from "../../orpc/base"

/**
 * `admin.system.status`: app version, migration bookkeeping, outbox counts and server time. The package
 * version is inlined at build time; nothing from the environment or the host leaves this handler.
 */
export const systemStatusRoute = base.admin.system.status.handler(async ({ context }) => {
  const status = await readSystemStatus(context.ctx.platform)
  return {
    version: apiPackage.version,
    migrations: status.migrations,
    outbox: status.outbox,
    backup: backupStatus(typeof process === "undefined" ? {} : process.env),
    time: context.ctx.now,
  }
})
