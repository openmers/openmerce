import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"
import { shopImage } from "../shop/catalog"
import { uploadCreateInput, uploadResultSchema, uploadTicketSchema } from "../shop/uploads"

// Admin media library (12-medya): upload with a signed URL, confirm, list, delete. Delete is
// refused while a product, digital asset, fulfillment or poster still uses the item.

const id = z.string().min(1).max(64)

export const adminMediaCreate = adminProcedure("media:write")
  .meta(agentTool({ risk: "write", summary: "Create a signed upload ticket for a media file." }))
  .input(uploadCreateInput.extend({ bucket: z.enum(["public", "private"]).default("public") }))
  .output(uploadTicketSchema)

export const adminMediaConfirm = adminProcedure("media:write")
  .meta(
    agentTool({ risk: "write", summary: "Confirm an uploaded media file and read its details." }),
  )
  .input(z.object({ id }))
  .output(uploadResultSchema)

export const adminMediaItem = z.object({
  id: z.string(),
  bucket: z.enum(["public", "private"]),
  mime: z.string().nullable(),
  bytes: z.number().int().nullable(),
  /** Public items only; private ones need a signed link. */
  image: shopImage.nullable(),
  createdAt: z.number().int(),
})

export const adminMediaList = adminProcedure("media:read")
  .meta(agentTool({ risk: "read", summary: "List media library items, newest first." }))
  .input(
    cursorInputSchema.extend({
      /** Ends with "/" for a type prefix ("image/"), otherwise an exact type ("application/pdf"). */
      mime: z.string().trim().min(1).max(100).optional(),
    }),
  )
  .output(pageSchema(adminMediaItem))

export const adminMediaDelete = adminProcedure("media:write")
  .meta(agentTool({ risk: "destructive", summary: "Delete a media item that nothing uses." }))
  .input(z.object({ id }))
  .output(z.object({ ok: z.literal(true) }))

export const adminMedia = {
  create: adminMediaCreate,
  confirm: adminMediaConfirm,
  list: adminMediaList,
  delete: adminMediaDelete,
}
