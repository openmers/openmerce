import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Admin blog tags: global (not channel-linked), translated names/slugs, identified by `public_id`.

const publicIdSchema = z.string().trim().min(1).max(64)
const translationSchema = z.object({
  lang: z.string().trim().min(2).max(10),
  name: z.string().trim().min(1).max(200),
  slug: z.string().trim().max(200).optional(),
})
const translationsSchema = z.array(translationSchema).min(1).max(50)

const storedTranslationSchema = z.object({
  lang: z.string(),
  name: z.string(),
  slug: z.string(),
})

export const postTagCreateInputSchema = z.object({
  publicId: z.string().min(1).max(64).optional(),
  translations: translationsSchema,
})

export const postTagUpdateInputSchema = z.object({
  publicId: publicIdSchema,
  version: z.number().int().min(0),
  translations: translationsSchema,
})

const postTagListItemSchema = z.object({
  publicId: z.string(),
  version: z.number().int(),
  name: z.string(),
  slug: z.string(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const postTagDetailSchema = z.object({
  publicId: z.string(),
  version: z.number().int(),
  translations: z.array(storedTranslationSchema),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const writeResultSchema = z.object({
  ok: z.literal(true),
  publicId: z.string(),
  version: z.number().int(),
})

/** `admin.postTags.list`: keyset list of all blog tags. */
export const adminPostTagsList = adminProcedure("pages:read")
  .meta(agentTool({ risk: "read", summary: "List blog tags." }))
  .input(cursorInputSchema)
  .output(pageSchema(postTagListItemSchema))

/** `admin.postTags.get`: one tag with translations. */
export const adminPostTagsGet = adminProcedure("pages:read")
  .meta(agentTool({ risk: "read", summary: "Read one blog tag with its translations." }))
  .input(z.object({ publicId: publicIdSchema }))
  .output(postTagDetailSchema)

/** `admin.postTags.create`: a global tag with translated names and slugs. */
export const adminPostTagsCreate = adminProcedure("pages:write")
  .meta(agentTool({ risk: "write", summary: "Create a blog tag with translated names." }))
  .input(postTagCreateInputSchema)
  .output(writeResultSchema)

/** `admin.postTags.update`: versioned tag translation set. */
export const adminPostTagsUpdate = adminProcedure("pages:write")
  .meta(agentTool({ risk: "write", summary: "Update a blog tag's translations." }))
  .input(postTagUpdateInputSchema)
  .output(writeResultSchema)

/** `admin.postTags.delete`: soft delete. */
export const adminPostTagsDelete = adminProcedure("pages:write")
  .meta(agentTool({ risk: "destructive", summary: "Delete a blog tag." }))
  .input(z.object({ publicId: publicIdSchema, version: z.number().int().min(0) }))
  .output(writeResultSchema)

export const adminPostTags = {
  list: adminPostTagsList,
  get: adminPostTagsGet,
  create: adminPostTagsCreate,
  update: adminPostTagsUpdate,
  delete: adminPostTagsDelete,
}
