import { contract, RpcError } from "@openmers/contract"
import {
  createPost,
  deletePost,
  duplicatePost,
  getPost,
  listPosts,
  setPostChannels,
  setPostTags,
  updatePost,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess } from "../accessScope"

const list = fromContract(contract.admin.posts.list)
const get = fromContract(contract.admin.posts.get)
const create = fromContract(contract.admin.posts.create)
const update = fromContract(contract.admin.posts.update)
const duplicate = fromContract(contract.admin.posts.duplicate)
const remove = fromContract(contract.admin.posts.delete)
const setChannels = fromContract(contract.admin.posts.setChannels)
const setTags = fromContract(contract.admin.posts.setTags)

/** Admin posts (`/rpc/admin/posts/*`): thin handlers over `core`, scoped to the current channel. */
export const postsRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json(await listPosts(c.var.rpc.ctx, c.req.valid("json")), 200),
  )
  .post("/get", get.guard, get.input, async (c) => {
    const { publicId } = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.posts.get, "posts", publicId)
    const post = await getPost(c.var.rpc.ctx, publicId)
    if (!post) throw new RpcError("NOT_FOUND", { message: "post not found" })
    return c.json(post, 200)
  })
  .post("/create", create.guard, create.input, async (c) => {
    const created = await createPost(c.var.rpc.ctx, c.req.valid("json"))
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/update", update.guard, update.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.posts.update, "posts", input.publicId)
    const updated = await updatePost(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, ...updated }, 200)
  })
  .post("/duplicate", duplicate.guard, duplicate.input, async (c) => {
    const { publicId } = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.posts.duplicate, "posts", publicId)
    const created = await duplicatePost(c.var.rpc.ctx, { publicId })
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/delete", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.posts.delete, "posts", input.publicId)
    const deleted = await deletePost(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, ...deleted }, 200)
  })
  .post("/setChannels", setChannels.guard, setChannels.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.posts.setChannels,
      "posts",
      input.publicId,
      input.channelIds,
    )
    const result = await setPostChannels(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, ...result }, 200)
  })
  .post("/setTags", setTags.guard, setTags.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.posts.setTags, "posts", input.publicId)
    const result = await setPostTags(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, ...result }, 200)
  })
