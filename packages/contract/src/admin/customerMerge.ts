import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

// Admin customer merge (11-musteriler §8): read-only preview and the irreversible merge.

const id = z.string().min(1).max(64)
const nonNegativeInt = z.number().int().nonnegative()

export const adminCustomerMergeProfileSchema = z.object({
  id: z.string(),
  email: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  state: z.string(),
  emailVerified: z.boolean(),
})

const mergeRowCountsSchema = z.object({
  orders: nonNegativeInt,
  carts: nonNegativeInt,
  addresses: nonNegativeInt,
  groupMemberships: nonNegativeInt,
  tags: nonNegativeInt,
  notes: nonNegativeInt,
  consents: nonNegativeInt,
  channelLinks: nonNegativeInt,
})

const mergeConflictsSchema = z.object({
  duplicateTags: z.array(z.string()),
  duplicateGroupMemberships: nonNegativeInt,
  addressesAfterMerge: nonNegativeInt,
  addressLimitExceeded: z.boolean(),
  emailVerifiedDiffers: z.boolean(),
  hiddenChannelOrders: nonNegativeInt,
})

export const adminCustomersMergePreview = adminProcedure("customers:read")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "Preview a customer merge: moved row counts, dedupe conflicts and blockers; writes nothing.",
    }),
  )
  .input(z.object({ keepId: id, mergeId: id }))
  .output(
    z.object({
      keep: adminCustomerMergeProfileSchema,
      merge: adminCustomerMergeProfileSchema,
      counts: mergeRowCountsSchema,
      conflicts: mergeConflictsSchema,
      canMerge: z.boolean(),
      blockers: z.array(z.string()),
    }),
  )

export const adminCustomersMerge = adminProcedure("customers:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary:
        "Irreversibly merge one customer into another: orders, carts, addresses, notes, consents, tags and groups move to the kept customer; the merged one can no longer sign in.",
    }),
  )
  .input(z.object({ keepId: id, mergeId: id }))
  .output(z.object({ ok: z.literal(true), counts: mergeRowCountsSchema }))
