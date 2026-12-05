import { deleteMedia } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.media.delete`: refused with 409 while anything still uses the item. */
export const deleteMediaRoute = base.admin.media.delete.handler(async ({ input, context }) => {
  await deleteMedia(context.ctx, { id: input.id })
  return { ok: true as const }
})
