import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"
import { shopCover } from "../shop/blog"

// Admin blog posts: translated title/slug/excerpt/Markdown body, SEO, author, publish date and
// per-channel visibility. Identified by `public_id`.

const publicIdSchema = z.string().trim().min(1).max(64)
const statusSchema = z.enum(["draft", "published"])
const translationSchema = z.object({
  lang: z.string().trim().min(2).max(10),
  title: z.string().trim().min(1).max(300),
  /** Missing/empty means "keep the stored slug or generate one from the title". */
  slug: z.string().trim().max(200).optional(),
  excerpt: z.string().max(2000).nullish(),
  bodyMd: z.string().max(200_000).nullish(),
  seoTitle: z.string().max(200).nullish(),
  seoDescription: z.string().max(500).nullish(),
})
const translationsSchema = z.array(translationSchema).min(1).max(50)

const storedTranslationSchema = z.object({
  lang: z.string(),
  title: z.string(),
  slug: z.string(),
  excerpt: z.string().nullable(),
  bodyMd: z.string(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
})

export const postCreateInputSchema = z.object({
  publicId: z.string().min(1).max(64).optional(),
  status: statusSchema.optional(),
  publishedAt: z.number().int().nullish(),
  authorName: z.string().max(200).nullish(),
  robots: z.string().max(200).nullish(),
  /** Cover media `public_id`; must be a public image of the same channel. */
  coverMediaId: z.string().trim().min(1).max(64).nullable().optional(),
  translations: translationsSchema,
})

export const postUpdateInputSchema = z.object({
  publicId: publicIdSchema,
  version: z.number().int().min(0),
  translations: translationsSchema.optional(),
  patch: z.object({
    status: statusSchema.optional(),
    publishedAt: z.number().int().nullish(),
    authorName: z.string().max(200).nullish(),
    robots: z.string().max(200).nullish(),
    /** `null` clears the cover; omitted keeps it. */
    coverMediaId: z.string().trim().min(1).max(64).nullable().optional(),
  }),
})

export const postSetChannelsInputSchema = z.object({
  publicId: publicIdSchema,
  channelIds: z.array(z.string().min(1).max(64)).max(100),
})

export const postSetTagsInputSchema = z.object({
  publicId: publicIdSchema,
  tagIds: z.array(z.string().min(1).max(64)).max(100),
})

const postListItemSchema = z.object({
  publicId: z.string(),
  version: z.number().int(),
  status: statusSchema,
  title: z.string(),
  slug: z.string(),
  publishedAt: z.number().int().nullable(),
  channelIds: z.array(z.string()),
  tagIds: z.array(z.string()),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const postDetailSchema = z.object({
  publicId: z.string(),
  version: z.number().int(),
  status: statusSchema,
  publishedAt: z.number().int().nullable(),
  authorName: z.string().nullable(),
  robots: z.string().nullable(),
  /** Cover media `public_id`, `null` when unset. */
  coverMediaId: z.string().nullable(),
  /** Ready URL for the cover preview; `null` when unset or the media is gone. */
  cover: shopCover.nullable(),
  translations: z.array(storedTranslationSchema),
  channelIds: z.array(z.string()),
  tagIds: z.array(z.string()),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

export const postListInputSchema = cursorInputSchema.extend({
  status: statusSchema.optional(),
  tag: z.string().max(64).optional(),
  /** Title contains this text (any language). */
  q: z.string().trim().max(100).optional(),
})

const writeResultSchema = z.object({
  ok: z.literal(true),
  publicId: z.string(),
  version: z.number().int(),
})

/** `admin.posts.list`: keyset list of the current channel's posts, newest published first. */
export const adminPostsList = adminProcedure("pages:read")
  .meta(agentTool({ risk: "read", summary: "List blog posts of the current channel." }))
  .input(postListInputSchema)
  .output(pageSchema(postListItemSchema))

/** `admin.posts.get`: one post with translations, channels and tag ids. */
export const adminPostsGet = adminProcedure("pages:read")
  .meta(agentTool({ risk: "read", summary: "Read one blog post with its translations." }))
  .input(z.object({ publicId: publicIdSchema }))
  .output(postDetailSchema)

/** `admin.posts.create`: linked to the caller's and the default channel. */
export const adminPostsCreate = adminProcedure("pages:write")
  .meta(agentTool({ risk: "write", summary: "Create a blog post with translated titles." }))
  .input(postCreateInputSchema)
  .output(writeResultSchema)

/** `admin.posts.update`: versioned patch of fields or the translation set. */
export const adminPostsUpdate = adminProcedure("pages:write")
  .meta(agentTool({ risk: "write", summary: "Update a blog post's fields or translations." }))
  .input(postUpdateInputSchema)
  .output(writeResultSchema)

/** `admin.posts.duplicate`: unpublished draft copy (no channels, same tags), " (copy)" titles. */
export const adminPostsDuplicate = adminProcedure("pages:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Copy a blog post with its tags as a new unpublished draft with no channels.",
    }),
  )
  .input(z.object({ publicId: publicIdSchema }))
  .output(writeResultSchema)

/** `admin.posts.delete`: soft delete. */
export const adminPostsDelete = adminProcedure("pages:write")
  .meta(agentTool({ risk: "destructive", summary: "Delete a blog post from the storefront." }))
  .input(z.object({ publicId: publicIdSchema, version: z.number().int().min(0) }))
  .output(writeResultSchema)

/** `admin.posts.setChannels`: replaces the whole set; an empty list hides it everywhere. */
export const adminPostsSetChannels = adminProcedure("pages:write")
  .meta(
    agentTool({
      risk: "destructive",
      name: "posts_set_channels",
      summary: "Replace a post's channel assignment; an empty list hides it everywhere.",
    }),
  )
  .input(postSetChannelsInputSchema)
  .output(z.object({ ok: z.literal(true), publicId: z.string(), channelIds: z.array(z.string()) }))

/** `admin.posts.setTags`: replaces the post's tag set; an empty list clears it. */
export const adminPostsSetTags = adminProcedure("pages:write")
  .meta(
    agentTool({
      risk: "destructive",
      name: "posts_set_tags",
      summary: "Replace a post's tags; an empty list clears them.",
    }),
  )
  .input(postSetTagsInputSchema)
  .output(z.object({ ok: z.literal(true), publicId: z.string(), tagIds: z.array(z.string()) }))

export const adminPosts = {
  list: adminPostsList,
  get: adminPostsGet,
  create: adminPostsCreate,
  update: adminPostsUpdate,
  duplicate: adminPostsDuplicate,
  delete: adminPostsDelete,
  setChannels: adminPostsSetChannels,
  setTags: adminPostsSetTags,
}
