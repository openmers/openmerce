import { contract } from "@openmers/contract"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopOutput, shopQuery } from "../../rpc/shopRoute"

const shape = contract.shop.catalog.channelInfo
const out = shopOutput(shape)

/** `GET /api/catalog/channel-info`: the resolved channel's code, default language and languages. */
export const channelInfoRoute = new Hono<RpcEnv>().get("/channel-info", shopQuery(shape), (c) => {
  const { channel } = c.var.rpc.ctx
  return c.json(
    out({ code: channel.code, defaultLang: channel.defaultLang, langs: [...channel.langs] }),
    200,
  )
})
