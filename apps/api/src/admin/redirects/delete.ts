import { deleteRedirect } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.redirects.delete`: removes one redirect of the request channel by its source path. */
export const deleteRedirectRoute = base.admin.redirects.delete.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "redirects", input.fromPath)
    const deleted = await deleteRedirect(context.ctx, input)
    return { ok: true as const, ...deleted }
  },
)
