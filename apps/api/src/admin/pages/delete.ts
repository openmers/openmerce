import { deletePage } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.pages.delete`: soft delete. */
export const deletePageRoute = base.admin.pages.delete.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "pages", input.publicId)
    const deleted = await deletePage(context.ctx, input)
    return { ok: true as const, ...deleted }
  },
)
