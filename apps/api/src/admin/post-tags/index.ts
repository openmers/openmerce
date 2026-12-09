import { contract } from "@openmers/contract"
import {
  createPostTag,
  deletePostTag,
  getPostTag,
  listPostTags,
  updatePostTag,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

const list = fromContract(contract.admin.postTags.list)
const get = fromContract(contract.admin.postTags.get)
const create = fromContract(contract.admin.postTags.create)
const update = fromContract(contract.admin.postTags.update)
const remove = fromContract(contract.admin.postTags.delete)

/** Admin blog tags (`/rpc/admin/post-tags/*`): global tags, thin handlers over `core`. */
export const postTagsRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json(await listPostTags(c.var.rpc.ctx, c.req.valid("json")), 200),
  )
  .post("/get", get.guard, get.input, async (c) => {
    const tag = await getPostTag(c.var.rpc.ctx, c.req.valid("json").publicId)
    if (!tag) throw new ORPCError("NOT_FOUND", { message: "tag not found" })
    return c.json(tag, 200)
  })
  .post("/create", create.guard, create.input, async (c) => {
    const created = await createPostTag(c.var.rpc.ctx, c.req.valid("json"))
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/update", update.guard, update.input, async (c) => {
    const updated = await updatePostTag(c.var.rpc.ctx, c.req.valid("json"))
    return c.json({ ok: true as const, ...updated }, 200)
  })
  .post("/delete", remove.guard, remove.input, async (c) => {
    const deleted = await deletePostTag(c.var.rpc.ctx, c.req.valid("json"))
    return c.json({ ok: true as const, ...deleted }, 200)
  })
