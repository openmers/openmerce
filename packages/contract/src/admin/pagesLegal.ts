import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { legalPagesMapSchema } from "../shared/legalPages"

/** `admin.pages.legalRoles.get`: the current channel's legal role → page assignment. */
export const adminPagesLegalRolesGet = adminProcedure("pages:read")
  .meta(
    agentTool({
      risk: "read",
      summary:
        "Read which page fills each legal role (terms, privacy, returns, shipping, distance sales).",
    }),
  )
  .output(legalPagesMapSchema)

/** `admin.pages.legalRoles.set`: replaces the assignment; every page must be published in the channel. */
export const adminPagesLegalRolesSet = adminProcedure("pages:write")
  .meta(
    agentTool({
      risk: "write",
      summary:
        "Assign published channel pages to legal roles (terms, privacy, returns, shipping, distance sales).",
    }),
  )
  .input(legalPagesMapSchema)
  .output(legalPagesMapSchema)

export const adminPagesLegalRoles = {
  get: adminPagesLegalRolesGet,
  set: adminPagesLegalRolesSet,
}
