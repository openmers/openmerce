import { contract } from "@openmers/contract"
import {
  addAddress,
  deleteAddress,
  listAccountAddresses,
  setDefaultAddress,
  updateAddress,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { Hono } from "hono"
import type { RpcEnv } from "../../rpc/context"
import { shopInput, shopOutput } from "../../rpc/shopRoute"
import { requireCustomer } from "./requireCustomer"

const addresses = contract.shop.account.addresses
const listOut = shopOutput(addresses.list)
const deleteOut = shopOutput(addresses.delete)
const setDefaultOut = shopOutput(addresses.setDefault)

/** Address book of the session customer (`/rpc/shop/account/addresses/*`); the owner never comes from input. */
export const addressesRoutes = new Hono<RpcEnv>()
  .post("/list", async (c) => {
    const context = c.var.rpc
    const customer = requireCustomer(context)
    const book = await listAccountAddresses(context.platform, customer.id)
    if (!book) throw new ORPCError("UNAUTHENTICATED")
    return c.json(
      listOut({
        version: book.version,
        items: book.items.map(({ publicId, ...a }) => ({ id: publicId, ...a })),
      }),
      200,
    )
  })
  .post("/create", shopInput(addresses.create), async (c) => {
    const customer = requireCustomer(c.var.rpc)
    const r = await addAddress(c.var.rpc.ctx, { customerId: customer.id, ...c.req.valid("json") })
    return c.json({ id: r.publicId, version: r.version }, 200)
  })
  .post("/update", shopInput(addresses.update), async (c) => {
    const customer = requireCustomer(c.var.rpc)
    const input = c.req.valid("json")
    const r = await updateAddress(c.var.rpc.ctx, {
      customerId: customer.id,
      publicId: input.id,
      version: input.version,
      address: input.address,
    })
    return c.json({ version: r.version }, 200)
  })
  .post("/delete", shopInput(addresses.delete), async (c) => {
    const customer = requireCustomer(c.var.rpc)
    const input = c.req.valid("json")
    const result = await deleteAddress(c.var.rpc.ctx, {
      customerId: customer.id,
      publicId: input.id,
      version: input.version,
    })
    return c.json(deleteOut(result), 200)
  })
  .post("/setDefault", shopInput(addresses.setDefault), async (c) => {
    const customer = requireCustomer(c.var.rpc)
    const input = c.req.valid("json")
    const result = await setDefaultAddress(c.var.rpc.ctx, {
      customerId: customer.id,
      publicId: input.id,
      version: input.version,
      kind: input.kind,
    })
    return c.json(setDefaultOut(result), 200)
  })
