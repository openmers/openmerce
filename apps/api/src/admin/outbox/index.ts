import { contract } from "@openmers/contract"
import { listDeadOutbox, listOutbox, requeueDead } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

const list = fromContract(contract.admin.outbox.list)
const listDead = fromContract(contract.admin.outbox.listDead)
const requeue = fromContract(contract.admin.outbox.requeue)

/** The cursor is the internal id, opaque to clients. */
function cursorOf(value: string | undefined): number | undefined {
  const cursor = value === undefined ? undefined : Number(value)
  if (cursor !== undefined && !Number.isSafeInteger(cursor)) {
    throw new ORPCError("INVALID_INPUT", { message: "invalid cursor" })
  }
  return cursor
}

/** Admin outbox (`/rpc/admin/outbox/*`): queue inspection and manual requeue. */
export const outboxRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) => {
    const input = c.req.valid("json")
    const page = await listOutbox(c.var.rpc.ctx.platform, {
      cursor: cursorOf(input.cursor),
      limit: input.limit,
      status: input.status,
    })
    return c.json(
      {
        items: page.items,
        nextCursor: page.nextCursor === null ? null : String(page.nextCursor),
      },
      200,
    )
  })
  .post("/listDead", listDead.guard, listDead.input, async (c) => {
    const input = c.req.valid("json")
    const page = await listDeadOutbox(c.var.rpc.ctx.platform, {
      cursor: cursorOf(input.cursor),
      limit: input.limit,
    })
    return c.json(
      {
        items: page.items,
        nextCursor: page.nextCursor === null ? null : String(page.nextCursor),
      },
      200,
    )
  })
  .post("/requeue", requeue.guard, requeue.input, async (c) => {
    const ok = await requeueDead(c.var.rpc.ctx.platform, c.req.valid("json").id, c.var.rpc.ctx.now)
    if (!ok) throw new ORPCError("NOT_FOUND", { message: "dead outbox row not found" })
    return c.json({ ok: true as const }, 200)
  })
