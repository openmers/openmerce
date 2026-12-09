import { addCustomerTag, removeCustomerTag } from "@openmers/core"
import { base } from "../../orpc/base"
import { adminCtx } from "../commerceCtx"

const add = base.admin.customers.tags.add.handler(async ({ input, context }) => {
  const { ctx } = await adminCtx(context)
  const { added } = await addCustomerTag(ctx, {
    customerPublicId: input.customerId,
    tag: input.tag,
  })
  return { ok: true as const, added }
})

const remove = base.admin.customers.tags.remove.handler(async ({ input, context }) => {
  const { ctx } = await adminCtx(context)
  const { removed } = await removeCustomerTag(ctx, {
    customerPublicId: input.customerId,
    tag: input.tag,
  })
  return { ok: true as const, removed }
})

/** Admin customer tags: same shape as `contract.admin.customers.tags`. */
export const tagsRouter = { add, remove }
