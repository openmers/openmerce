import { contract, RpcError } from "@openmers/contract"
import { auditStatement, listDeadOutbox, listOutbox, requeueDead } from "@openmers/core"
import { outbox } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { auditActorOf } from "../auditActor"
import { assertGlobalAccess } from "../globalAccess"

const list = fromContract(contract.admin.outbox.list)
const listDead = fromContract(contract.admin.outbox.listDead)
const requeue = fromContract(contract.admin.outbox.requeue)

/** The cursor is the internal id, opaque to clients. */
function cursorOf(value: string | undefined): number | undefined {
  const cursor = value === undefined ? undefined : Number(value)
  if (cursor !== undefined && !Number.isSafeInteger(cursor)) {
    throw new RpcError("INVALID_INPUT", { message: "invalid cursor" })
  }
  return cursor
}

/** Admin outbox (`/rpc/admin/outbox/*`): queue inspection and manual requeue. */
export const outboxRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) => {
    // One queue for the whole installation; its rows span every channel.
    assertGlobalAccess(c.var.rpc, contract.admin.outbox.list)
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
    assertGlobalAccess(c.var.rpc, contract.admin.outbox.listDead)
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
    const { id } = c.req.valid("json")
    const rpc = c.var.rpc
    assertGlobalAccess(rpc, contract.admin.outbox.requeue)
    // Same condition as the requeue: a row that is not dead writes no audit row. Ids only, no payload.
    const audit = auditStatement(
      rpc.platform.db,
      {
        actor: auditActorOf(rpc.ctx.actor),
        action: "outbox:requeue",
        entityType: "outbox",
        entityPublicId: id,
        requestId: rpc.ctx.requestId,
      },
      rpc.now,
      sql`EXISTS (SELECT 1 FROM ${outbox} WHERE ${and(eq(outbox.publicId, id), eq(outbox.status, "dead"))})`,
    )
    const ok = await requeueDead(rpc.platform, id, rpc.now, [audit])
    if (!ok) throw new RpcError("NOT_FOUND", { message: "dead outbox row not found" })
    return c.json({ ok: true as const }, 200)
  })
