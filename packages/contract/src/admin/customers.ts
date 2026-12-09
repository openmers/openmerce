import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { pageSchema } from "../shared/pagination"

// Admin customers (11-musteriler): channel-scoped reads, newest first, search over email,
// first/last name and phone, plus GDPR anonymization.

const id = z.string().min(1).max(64)
const cursorInput = z.object({
  cursor: z.string().min(1).max(512).optional(),
  limit: z.number().int().min(1).max(100).optional(),
})

export const adminCustomerSummarySchema = z.object({
  id: z.string(),
  email: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  phone: z.string().nullable(),
  state: z.string(),
  createdAt: z.number().int(),
})

const customerOrderSchema = z.object({
  id: z.string(),
  number: z.string(),
  placedAt: z.number().int(),
  state: z.string(),
  totalGross: z.number().int(),
})

export const adminCustomerProfileSchema = adminCustomerSummarySchema.extend({
  groups: z.array(z.string()),
  addressCount: z.number().int().nonnegative(),
  defaultAddressCount: z.number().int().nonnegative(),
  orderCount: z.number().int().nonnegative(),
  paidTotal: z.number().int().nonnegative(),
  currency: z.string(),
  lastOrders: z.array(customerOrderSchema),
})

export const adminCustomersList = adminProcedure("customers:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "List customers, newest first; search by name, email or phone.",
    }),
  )
  .input(
    cursorInput.extend({
      q: z.string().trim().max(100).optional(),
      state: z.enum(["active", "disabled", "anonymized"]).optional(),
    }),
  )
  .output(pageSchema(adminCustomerSummarySchema))

export const adminCustomersGet = adminProcedure("customers:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "Read one customer profile with groups and recent orders.",
    }),
  )
  .input(z.object({ id }))
  .output(z.object({ customer: adminCustomerProfileSchema }))

export const adminCustomersAnonymize = adminProcedure("customers:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Erase a customer's personal data and linked account; orders are retained.",
    }),
  )
  .input(z.object({ id }))
  .output(z.object({ ok: z.literal(true), changed: z.boolean() }))

export const adminCustomers = {
  list: adminCustomersList,
  get: adminCustomersGet,
  anonymize: adminCustomersAnonymize,
}
