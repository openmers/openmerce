import { contract } from "@openmers/contract"
import { updateChannel } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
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
    let n = 0
    try {
      n = await updateChannel(c.var.rpc.platform, channel.id, patch, c.var.rpc.now, version)
    } catch (error) {
      rethrowChannel(error)
    }
    if (n === 0) throw new ORPCError("CONFLICT", { message: "channel was changed elsewhere" })
    c.var.rpc.invalidateChannels()
    return c.json({ ok: true as const, id, version: version + 1 }, 200)
  })
  .route("/domains", domainsRoutes)
