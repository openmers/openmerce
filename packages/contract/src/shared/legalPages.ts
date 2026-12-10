import { z } from "zod"

// Legal page roles shared by the admin assignment form and the storefront link output. Keep this
// list in sync with `LEGAL_PAGE_ROLES` in `@openmers/core` (settings/pages feature).

export const legalPageRoles = ["terms", "privacy", "returns", "shipping", "distance-sales"] as const

export const legalPageRoleSchema = z.enum(legalPageRoles)

const publicId = z.string().trim().min(1).max(64)

/** Full role → page map; `null` means the role is not assigned. */
export const legalPagesMapSchema = z.object({
  terms: publicId.nullable(),
  privacy: publicId.nullable(),
  returns: publicId.nullable(),
  shipping: publicId.nullable(),
  "distance-sales": publicId.nullable(),
})
