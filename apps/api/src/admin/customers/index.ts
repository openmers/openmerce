import { getAdminCustomer, listAdminCustomers } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { customerProfile, customerSummary } from "./view"

const list = base.admin.customers.list.handler(async ({ input, context }) => {
  const page = await listAdminCustomers(context.platform, {
    channelId: context.ctx.channel.id,
    ...input,
  })
  return { items: page.items.map(customerSummary), nextCursor: page.nextCursor }
})

const get = base.admin.customers.get.handler(async ({ input, context }) => {
  const customer = await getAdminCustomer(context.platform, {
    customerPublicId: input.id,
    channelId: context.ctx.channel.id,
    currency: context.ctx.currency,
  })
  if (!customer) throw new ORPCError("NOT_FOUND")
  return { customer: customerProfile(customer) }
})

/** Admin customers router: same shape as `contract.admin.customers`. */
export const customersRouter = { list, get }
