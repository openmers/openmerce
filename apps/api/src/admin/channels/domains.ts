import { contract } from "@openmers/contract"
import {
  insertChannelDomain,
  normalizeHost,
  removeChannelDomain,
  setPrimaryChannelDomain,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { rethrowChannel, targetChannelOr404 } from "./lookup"

const add = fromContract(contract.admin.channels.domains.add)
const remove = fromContract(contract.admin.channels.domains.remove)
const setPrimary = fromContract(contract.admin.channels.domains.setPrimary)

const locked = (message: string) => new ORPCError("DOMAIN_LOCKED", { message })

/** Admin channel domains (`/rpc/admin/channels/domains/*`): snapshot-backed writes over `core`. */
export const domainsRoutes = new Hono<RpcEnv>()
  .post("/add", add.guard, add.input, async (c) => {
    const input = c.req.valid("json")
    const channel = targetChannelOr404(c.var.rpc, contract.admin.channels.domains.add, input.id)
    const domain = normalizeHost(input.domain)
    if (!domain) throw new ORPCError("INVALID_INPUT", { message: "domain is empty" })
    try {
      await insertChannelDomain(
        c.var.rpc.platform,
        { channelId: channel.id, domain, isPrimary: channel.domains.length === 0 },
        c.var.rpc.now,
      )
    } catch (error) {
      rethrowChannel(error)
    }
    c.var.rpc.invalidateChannels()
    return c.json({ ok: true as const }, 200)
  })
  .post("/remove", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    const channel = targetChannelOr404(c.var.rpc, contract.admin.channels.domains.remove, input.id)
    const domain = normalizeHost(input.domain)
    const row = channel.domains.find((d) => d.domain === domain)
    if (!row) throw new ORPCError("NOT_FOUND", { message: "domain not found" })
    if (c.var.rpc.host && normalizeHost(c.var.rpc.host) === domain) {
      throw locked("this request came from this domain")
    }
    if (row.isPrimary && (channel.isDefault || channel.domains.length > 1)) {
      throw locked("make another domain primary first")
    }
    // The SQL guard covers a stale snapshot for the default channel's last domain.
    if ((await removeChannelDomain(c.var.rpc.platform, channel.id, domain)) === 0) {
      throw locked("the default channel's last domain cannot be removed")
    }
    c.var.rpc.invalidateChannels()
    return c.json({ ok: true as const }, 200)
  })
  .post("/setPrimary", setPrimary.guard, setPrimary.input, async (c) => {
    const input = c.req.valid("json")
    const channel = targetChannelOr404(
      c.var.rpc,
      contract.admin.channels.domains.setPrimary,
      input.id,
    )
    const n = await setPrimaryChannelDomain(
      c.var.rpc.platform,
      channel.id,
      input.domain,
      c.var.rpc.now,
    )
    if (n === 0) throw new ORPCError("NOT_FOUND", { message: "domain not found" })
    c.var.rpc.invalidateChannels()
    return c.json({ ok: true as const }, 200)
  })
