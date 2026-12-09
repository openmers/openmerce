import type { Context } from "hono"
import type { RpcEnv } from "../../rpc/context"

/**
 * `shop.health` (`02-api-ve-istek-baglami` §8.9): thin handler — no input, no permission (public),
 * not even a single `core` call. The channel comes from `Ctx`; an anonymous request costs zero database round trips.
 */
export const getHealth = (c: Context<RpcEnv>) =>
  c.json({ ok: true as const, channel: c.var.rpc.ctx.channel.code }, 200)
