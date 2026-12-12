import { contract, RpcError } from "@openmers/contract"
import {
  ADMIN_UPLOADS,
  confirmUpload,
  createUpload,
  deleteMedia,
  listMedia,
  PRIVATE_ADMIN_UPLOADS,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess } from "../accessScope"
import { auditActorOf } from "../auditActor"

const create = fromContract(contract.admin.media.create)
const confirm = fromContract(contract.admin.media.confirm)
const list = fromContract(contract.admin.media.list)
const remove = fromContract(contract.admin.media.delete)

/** Admin media (`/rpc/admin/media/*`): thin handlers over `core`. */
export const mediaRoutes = new Hono<RpcEnv>()
  .post("/create", create.guard, create.input, async (c) => {
    const input = c.req.valid("json")
    return c.json(
      await createUpload(c.var.rpc.ctx, {
        mime: input.mime,
        bytes: input.bytes,
        policy: input.bucket === "private" ? PRIVATE_ADMIN_UPLOADS : ADMIN_UPLOADS,
        bucket: input.bucket,
        prefix: "media",
      }),
      200,
    )
  })
  .post("/confirm", confirm.guard, confirm.input, async (c) => {
    const r = await confirmUpload(c.var.rpc.ctx, {
      id: c.req.valid("json").id,
      policy: ADMIN_UPLOADS,
      privatePolicy: PRIVATE_ADMIN_UPLOADS,
    })
    return c.json(
      { id: r.id, status: r.status, width: r.width, height: r.height, reason: r.reason ?? null },
      200,
    )
  })
  .post("/list", list.guard, list.input, async (c) => {
    const input = c.req.valid("json")
    const cursor = input.cursor === undefined ? undefined : Number(input.cursor)
    if (cursor !== undefined && !Number.isSafeInteger(cursor)) {
      throw new RpcError("INVALID_INPUT", { message: "invalid cursor" })
    }
    const page = await listMedia(c.var.rpc.ctx, { cursor, limit: input.limit, mime: input.mime })
    return c.json(
      {
        items: page.items,
        nextCursor: page.nextCursor === null ? null : String(page.nextCursor),
      },
      200,
    )
  })
  .post("/delete", remove.guard, remove.input, async (c) => {
    const { id } = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.media.delete, "media", id)
    const rpc = c.var.rpc
    await deleteMedia(
      rpc.ctx,
      { id },
      { actor: auditActorOf(rpc.ctx.actor), requestId: rpc.ctx.requestId },
    )
    return c.json({ ok: true as const }, 200)
  })
