import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

const id = z.string().min(1).max(64)

/** Read-only digital download entitlements; never returns the claim token. */
export const orderEntitlementSchema = z.object({
  publicId: z.string(),
  label: z.string(),
  downloads: z.number().int(),
  downloadLimit: z.number().int(),
  remaining: z.number().int(),
  expiresAt: z.number().int(),
  revokedAt: z.number().int().nullable(),
})

export const adminOrdersEntitlementsList = adminProcedure("orders:read")
  .meta(agentTool({ risk: "read", summary: "List an order's digital download entitlements." }))
  .input(z.object({ orderId: id }))
  .output(z.object({ items: z.array(orderEntitlementSchema) }))
