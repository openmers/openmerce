import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

// Downloadable files of a digital variant (10-kargo §7). The file is uploaded with
// `admin.media.create` into the private bucket and confirmed; these procedures only link it, so an
// agent can attach a file a person uploaded. No storage key or link is ever returned.

const id = z.string().min(1).max(64)

/** File name shown to the buyer: no path separators or control characters. */
export const digitalLabelSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
  .regex(/^[^\u0000-\u001f\u007f/\\]+$/, "file name must not contain slashes or control characters")

export const digitalAssetSchema = z.object({
  mediaId: z.string(),
  label: z.string().nullable(),
  version: z.number().int(),
  mime: z.string().nullable(),
  bytes: z.number().int().nullable(),
  createdAt: z.number().int(),
})

export const adminProductsDigitalList = adminProcedure("products:read")
  .meta(agentTool({ risk: "read", summary: "List the downloadable files of a digital variant." }))
  .input(z.object({ variantId: id }))
  .output(z.object({ items: z.array(digitalAssetSchema) }))

export const adminProductsDigitalAttach = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "write",
      summary:
        "Attach an uploaded, confirmed private media file to a digital variant as its next version.",
    }),
  )
  .input(z.object({ variantId: id, mediaId: id, label: digitalLabelSchema }))
  .output(z.object({ ok: z.literal(true), version: z.number().int() }))

export const adminProductsDigitalRemove = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Detach a file from a digital variant; new buyers no longer receive it.",
    }),
  )
  .input(z.object({ variantId: id, mediaId: id }))
  .output(z.object({ ok: z.literal(true) }))

export const adminProductsDigital = {
  list: adminProductsDigitalList,
  attach: adminProductsDigitalAttach,
  remove: adminProductsDigitalRemove,
}
