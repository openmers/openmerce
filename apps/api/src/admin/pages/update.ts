import { updatePage } from "@openmers/core"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.pages.update`: versioned patch of status/robots or translations. */
export const updatePageRoute = base.admin.pages.update.handler(
  async ({ input, context, procedure }) => {
    await assertRecordAccess(context, procedure, "pages", input.publicId)
    const updated = await updatePage(context.ctx, input)
    return { ok: true as const, ...updated }
  },
)
