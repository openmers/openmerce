import { contract, RpcError } from "@openmers/contract"
import { auditStatement, fullReindexJob, updateChannel } from "@openmers/core"
import { channels } from "@openmers/db"
import { sql } from "drizzle-orm"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { auditActorOf } from "../auditActor"
import { domainsRoutes } from "./domains"
import { channelOr404, rethrowChannel, targetChannelOr404 } from "./lookup"

const get = fromContract(contract.admin.channels.get)
const update = fromContract(contract.admin.channels.update)

/** Admin channels (`/rpc/admin/channels/*`): snapshot reads and conditional settings writes. */
export const channelsRoutes = new Hono<RpcEnv>()
  .post("/list", guardOf(contract.admin.channels.list), (c) =>
    c.json(
      c.var.rpc.snapshot.channels.map((channel) => ({
        id: channel.publicId,
        code: channel.code,
        defaultCurrency: channel.defaultCurrency,
        defaultLang: channel.defaultLang,
        isDefault: channel.isDefault,
      })),
      200,
    ),
  )
  .post("/get", get.guard, get.input, (c) => {
    const channel = channelOr404(c.var.rpc, c.req.valid("json").id)
    return c.json(
      {
        id: channel.publicId,
        code: channel.code,
        defaultCurrency: channel.defaultCurrency,
        defaultLang: channel.defaultLang,
        isDefault: channel.isDefault,
        currencies: channel.currencies,
        langs: channel.langs,
        timezone: channel.timezone,
        version: channel.settingsVersion,
        domains: channel.domains.map((d) => ({
          domain: d.domain,
          isPrimary: d.isPrimary,
          secondaryMode: d.secondaryMode,
          defaultLang: d.defaultLang,
        })),
      },
      200,
    )
  })
  .post("/update", update.guard, update.input, async (c) => {
    const input = c.req.valid("json")
    const channel = targetChannelOr404(c.var.rpc, contract.admin.channels.update, input.id)
    const { id, version, ...patch } = input
    const rpc = c.var.rpc
    // Before/after of the fields that differ from the snapshot; no audit row when none do.
    const keys = (Object.keys(patch) as (keyof typeof patch)[]).filter(
      (key) => JSON.stringify(patch[key]) !== JSON.stringify(channel[key]),
    )
    // Same version condition as the update: a conflict writes no audit or job row.
    const versionMatches = sql`EXISTS (SELECT 1 FROM ${channels} WHERE ${channels.id} = ${channel.id} AND ${channels.settingsVersion} = ${version})`
    const extra = keys.length
      ? [
          auditStatement(
            rpc.platform.db,
            {
              actor: auditActorOf(rpc.ctx.actor),
              action: "channels:update",
              entityType: "channel",
              entityPublicId: channel.publicId,
              channelId: channel.id,
              before: Object.fromEntries(keys.map((key) => [key, channel[key]])),
              after: Object.fromEntries(keys.map((key) => [key, patch[key]])),
              requestId: rpc.ctx.requestId,
            },
            rpc.now,
            versionMatches,
          ),
        ]
      : []
    // Catalog index rows carry each channel's languages and currency; rebuild them when those change.
    if (keys.some((key) => key === "langs" || key === "defaultCurrency")) {
      extra.push(fullReindexJob(rpc.platform, 0, rpc.now, versionMatches))
    }
    let n = 0
    try {
      n = await updateChannel(rpc.platform, channel.id, patch, rpc.now, version, extra)
    } catch (error) {
      rethrowChannel(error)
    }
    if (n === 0) throw new RpcError("CONFLICT", { message: "channel was changed elsewhere" })
    c.var.rpc.invalidateChannels()
    return c.json({ ok: true as const, id, version: version + 1 }, 200)
  })
  .route("/domains", domainsRoutes)
