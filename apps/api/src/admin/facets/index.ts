import { contract, RpcError } from "@openmers/contract"
import {
  createFacet,
  createFacetValue,
  deleteFacet,
  deleteFacetValue,
  getFacet,
  listFacets,
  setFacetChannels,
  setFacetValueChannels,
  updateFacet,
  updateFacetValue,
} from "@openmers/core"
import { Hono } from "hono"
import { fromContract } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"
import { assertRecordAccess, facetValueKey } from "../accessScope"
import { hasGlobalAccess } from "../globalAccess"

const list = fromContract(contract.admin.facets.list)
const get = fromContract(contract.admin.facets.get)
const create = fromContract(contract.admin.facets.create)
const update = fromContract(contract.admin.facets.update)
const remove = fromContract(contract.admin.facets.delete)
const setChannels = fromContract(contract.admin.facets.setChannels)
const createValue = fromContract(contract.admin.facets.values.create)
const updateValue = fromContract(contract.admin.facets.values.update)
const removeValue = fromContract(contract.admin.facets.values.delete)
const setValueChannels = fromContract(contract.admin.facets.values.setChannels)

/** Admin facets (`/rpc/admin/facets/*`): thin handlers over `core`, scoped to the current channel. */
export const facetsRoutes = new Hono<RpcEnv>()
  .post("/list", list.guard, list.input, async (c) =>
    c.json(await listFacets(c.var.rpc.ctx, c.req.valid("json")), 200),
  )
  .post("/get", get.guard, get.input, async (c) => {
    const { code } = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.facets.get, "facets", code)
    const facet = await getFacet(c.var.rpc.ctx, code)
    if (!facet) throw new RpcError("NOT_FOUND", { message: "facet not found" })
    if (hasGlobalAccess(c.var.rpc, contract.admin.facets.get)) return c.json(facet, 200)
    // Same visibility as the list: values linked to the request channel, or to no channel.
    const channel = c.var.rpc.ctx.channel.publicId
    const values = facet.values.filter(
      (value) => value.channelIds.length === 0 || value.channelIds.includes(channel),
    )
    return c.json({ ...facet, values }, 200)
  })
  .post("/create", create.guard, create.input, async (c) => {
    const created = await createFacet(c.var.rpc.ctx, c.req.valid("json"))
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/update", update.guard, update.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.facets.update, "facets", input.code)
    const updated = await updateFacet(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...updated }, 200)
  })
  .post("/delete", remove.guard, remove.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(c.var.rpc, contract.admin.facets.delete, "facets", input.code)
    // Values carry their own channels; deleting the facet deletes them too.
    for (const value of (await getFacet(c.var.rpc.ctx, input.code))?.values ?? []) {
      await assertRecordAccess(
        c.var.rpc,
        contract.admin.facets.delete,
        "facetValues",
        facetValueKey(input.code, value.code),
      )
    }
    const deleted = await deleteFacet(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...deleted }, 200)
  })
  .post("/setChannels", setChannels.guard, setChannels.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.facets.setChannels,
      "facets",
      input.code,
      input.channelIds,
    )
    const result = await setFacetChannels(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...result }, 200)
  })
  .post("/values/create", createValue.guard, createValue.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.facets.values.create,
      "facets",
      input.facetCode,
    )
    const created = await createFacetValue(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...created }, 200)
  })
  .post("/values/update", updateValue.guard, updateValue.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.facets.values.update,
      "facetValues",
      facetValueKey(input.facetCode, input.code),
    )
    const updated = await updateFacetValue(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...updated }, 200)
  })
  .post("/values/delete", removeValue.guard, removeValue.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.facets.values.delete,
      "facetValues",
      facetValueKey(input.facetCode, input.code),
    )
    const deleted = await deleteFacetValue(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...deleted }, 200)
  })
  .post("/values/setChannels", setValueChannels.guard, setValueChannels.input, async (c) => {
    const input = c.req.valid("json")
    await assertRecordAccess(
      c.var.rpc,
      contract.admin.facets.values.setChannels,
      "facetValues",
      facetValueKey(input.facetCode, input.code),
      input.channelIds,
    )
    const result = await setFacetValueChannels(c.var.rpc.ctx, input)
    c.var.rpc.invalidateCommerce?.()
    return c.json({ ok: true as const, ...result }, 200)
  })
