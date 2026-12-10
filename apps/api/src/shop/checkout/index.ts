import { contract } from "@openmers/contract"
import { Hono } from "hono"
import { type RpcEnv, shopContext } from "../../rpc/context"
import { shopInput } from "../../rpc/shopRoute"
import { issue, redeem } from "./handoff"
import { reserve } from "./reserve"
import { checkoutReturn } from "./return"

const shape = contract.shop.checkout

/** Shop checkout (`/rpc/shop/checkout/*`): reservation, the payment return page and the app handoff. */
export const checkoutRoutes = new Hono<RpcEnv>()
  .use(shopContext)
  .post("/reserve", shopInput(shape.reserve), async (c) =>
    c.json(await reserve(c.var.rpc, c.req.valid("json")), 200),
  )
  .post("/return", shopInput(shape.return), async (c) =>
    c.json(await checkoutReturn(c.var.rpc, c.req.valid("json")), 200),
  )
  .post("/handoff/issue", async (c) => c.json(await issue(c.var.rpc), 200))
  .post("/handoff/redeem", shopInput(shape.handoff.redeem), async (c) =>
    c.json(await redeem(c.var.rpc, c.req.valid("json")), 200),
  )
