import { getPage } from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { base } from "../../orpc/base"
import { assertRecordAccess } from "../accessScope"

/** `admin.pages.get`: normalized read; unknown or out-of-policy page 404. */
export const getPageRoute = base.admin.pages.get.handler(async ({ input, context, procedure }) => {
  await assertRecordAccess(context, procedure, "pages", input.publicId)
  const page = await getPage(context.ctx, input.publicId)
  if (!page) throw new ORPCError("NOT_FOUND", { message: "page not found" })
  return page
})
