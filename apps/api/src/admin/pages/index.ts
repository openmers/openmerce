import { contract, getAgentTool, RpcError } from "@openmers/contract"
import {
  createPage,
  deletePage,
  duplicatePage,
  getLegalRoleAssignment,
  getPage,
  LEGAL_TEMPLATES,
  listPages,
  setLegalRoleAssignment,
  setPageChannels,
  updatePage,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract, guardOf, requirePermission } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess } from "../accessScope"

const list = fromContract(contract.admin.pages.list)
const get = fromContract(contract.admin.pages.get)
const create = fromContract(contract.admin.pages.create)
const update = fromContract(contract.admin.pages.update)
const duplicate = fromContract(contract.admin.pages.duplicate)
const remove = fromContract(contract.admin.pages.delete)
const setChannels = fromContract(contract.admin.pages.setChannels)
const legalRolesGet = guardOf(contract.admin.pages.legalRoles.get)
const legalRolesSet = fromContract(contract.admin.pages.legalRoles.set)

/** Admin pages (`/rpc/admin/pages/*`): thin handlers over `core`, scoped to the current channel. */
export const pagesRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json(await listPages(c.var.rpc.ctx, c.req.valid("json")), 200),
  )
  .post("/legalRoles/get", legalRolesGet, async (c) =>
    c.json(await getLegalRoleAssignment(c.var.rpc.ctx), 200),
  )
  .post("/legalRoles/set", legalRolesSet.guard, legalRolesSet.input, async (c) =>
    c.json(await setLegalRoleAssignment(c.var.rpc.ctx, c.req.valid("json")), 200),
  )
  .post(
    "/legalTemplates",
    requirePermission("pages:read", {
      agentTool: getAgentTool(contract.admin.pages.legalTemplates as never),
    }),
    (c) => c.json([...LEGAL_TEMPLATES], 200),
  )
  .post("/get", get.guard, get.input, async (c) => {
    const { publicId } = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.pages.get, "pages", publicId)
    const page = await getPage(c.var.rpc.ctx, publicId)
    if (!page) throw new RpcError("NOT_FOUND", { message: "page not found" })
    return c.json(page, 200)
  })
  .post("/create", create.guard, create.input, async (c) => {
    const created = await createPage(c.var.rpc.ctx, c.req.valid("json"))
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/update", update.guard, update.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.pages.update, "pages", input.publicId)
    const updated = await updatePage(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, ...updated }, 200)
  })
  .post("/duplicate", duplicate.guard, duplicate.input, async (c) => {
    const { publicId } = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.pages.duplicate, "pages", publicId)
    const created = await duplicatePage(c.var.rpc.ctx, { publicId })
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/delete", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.pages.delete, "pages", input.publicId)
    const deleted = await deletePage(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, ...deleted }, 200)
  })
  .post("/setChannels", setChannels.guard, setChannels.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.pages.setChannels,
      "pages",
      input.publicId,
      input.channelIds,
    )
    const result = await setPageChannels(c.var.rpc.ctx, input)
    return c.json({ ok: true as const, ...result }, 200)
  })
