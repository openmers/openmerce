import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Admin collections surface: a tree of collections with per-language names/slugs, channel links and
// manual product membership. Identified by `public_id`; rule-based `filters` are not supported yet.

const publicIdSchema = z.string().trim().min(1).max(64)
const translationSchema = z.object({
  lang: z.string().trim().min(2).max(10),
  name: z.string().trim().min(1).max(300),
  /** Missing/empty means "keep the stored slug or generate one from the name". */
  slug: z.string().trim().max(200).optional(),
  description: z.string().max(50_000).nullish(),
  seoTitle: z.string().max(200).nullish(),
  seoDescription: z.string().max(500).nullish(),
})
const translationsSchema = z.array(translationSchema).min(1).max(50)
const channelIdsSchema = z.array(z.string().min(1).max(64)).max(100)
const productIdsSchema = z.array(z.string().min(1).max(64)).max(500)
const positionSchema = z.number().int().min(0)

const storedTranslationSchema = z.object({
  lang: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
})

const collectionFilterOpSchema = z.object({
  code: z.string(),
  args: z.record(z.string(), z.unknown()),
})

const inheritedFilterGroupSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  filters: z.array(collectionFilterOpSchema),
})

export const collectionCreateInputSchema = z.object({
  publicId: z.string().min(1).max(64).optional(),
  parentId: z.string().min(1).max(64).nullable().optional(),
  position: positionSchema.optional(),
  translations: translationsSchema,
  robots: z.string().max(200).nullish(),
  inheritFilters: z.boolean().optional(),
  /** Rejected by the core when non-empty: rule-based membership is not supported yet. */
  filters: z.array(z.unknown()).optional(),
})

export const collectionUpdateInputSchema = z.object({
  publicId: publicIdSchema,
  version: z.number().int().min(0),
  translations: translationsSchema.optional(),
  patch: z.object({
    robots: z.string().max(200).nullish(),
    inheritFilters: z.boolean().optional(),
  }),
  filters: z.array(z.unknown()).optional(),
})

export const collectionMoveInputSchema = z.object({
  publicId: publicIdSchema,
  parentId: z.string().min(1).max(64).nullable(),
  position: positionSchema,
})

export const collectionSetChannelsInputSchema = z.object({
  publicId: publicIdSchema,
  channelIds: channelIdsSchema,
})

export const collectionSetProductsInputSchema = z.object({
  publicId: publicIdSchema,
  productPublicIds: productIdsSchema,
})

const collectionListItemSchema = z.object({
  publicId: z.string(),
  version: z.number().int(),
  parentId: z.string().nullable(),
  position: z.number().int(),
  name: z.string(),
  slug: z.string(),
  productCount: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const collectionDetailSchema = z.object({
  publicId: z.string(),
  version: z.number().int(),
  parentId: z.string().nullable(),
  position: z.number().int(),
  inheritFilters: z.boolean(),
  /** Ancestors whose filters this collection inherits, nearest first. */
  inheritedFilters: z.array(inheritedFilterGroupSchema),
  robots: z.string().nullable(),
  translations: z.array(storedTranslationSchema),
  channelIds: z.array(z.string()),
  productPublicIds: z.array(z.string()),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const collectionWriteResultSchema = z.object({
  ok: z.literal(true),
  publicId: z.string(),
  version: z.number().int(),
})

const collectionMembershipResultSchema = z.object({
  ok: z.literal(true),
  publicId: z.string(),
  productPublicIds: z.array(z.string()),
})

/**
 * `admin.collections.list`: keyset page, optionally scoped to one parent or to roots. With `q`
 * (name or slug contains, any language) it searches every level and `parentId` is ignored.
 */
export const adminCollectionsList = adminProcedure("products:read")
  .meta(agentTool({ risk: "read", summary: "List or search collections of the current channel." }))
  .input(
    cursorInputSchema.extend({
      parentId: z.string().min(1).max(64).nullable().optional(),
      q: z.string().trim().max(100).optional(),
    }),
  )
  .output(pageSchema(collectionListItemSchema))

/** `admin.collections.get`: one collection with translations, channels and member products. */
export const adminCollectionsGet = adminProcedure("products:read")
  .meta(
    agentTool({ risk: "read", summary: "Read one collection with its translations and members." }),
  )
  .input(z.object({ publicId: publicIdSchema }))
  .output(collectionDetailSchema)

/** `admin.collections.create`: linked to the caller's and the default channel. */
export const adminCollectionsCreate = adminProcedure("products:write")
  .meta(
    agentTool({ risk: "write", summary: "Create a collection with translated names and slugs." }),
  )
  .input(collectionCreateInputSchema)
  .output(collectionWriteResultSchema)

/** `admin.collections.update`: versioned patch of fields or the translation set. */
export const adminCollectionsUpdate = adminProcedure("products:write")
  .meta(agentTool({ risk: "write", summary: "Update a collection's fields or translations." }))
  .input(collectionUpdateInputSchema)
  .output(collectionWriteResultSchema)

/** `admin.collections.duplicate`: hidden copy (no channels) with " (copy)" names and free slugs. */
export const adminCollectionsDuplicate = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Copy a collection with its products as a new hidden one (no channels).",
    }),
  )
  .input(z.object({ publicId: publicIdSchema }))
  .output(collectionWriteResultSchema)

/** `admin.collections.delete`: soft delete; refuses a collection with live children. */
export const adminCollectionsDelete = adminProcedure("products:delete")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Delete a collection; move or delete its children first.",
    }),
  )
  .input(z.object({ publicId: publicIdSchema, version: z.number().int().min(0) }))
  .output(collectionWriteResultSchema)

/** `admin.collections.move`: re-parent/position; cycles and the depth cap are refused. */
export const adminCollectionsMove = adminProcedure("products:write")
  .meta(agentTool({ risk: "write", summary: "Move a collection under another parent." }))
  .input(collectionMoveInputSchema)
  .output(z.object({ ok: z.literal(true), publicId: z.string() }))

/** `admin.collections.setChannels`: replaces the whole set; an empty list hides it everywhere. */
export const adminCollectionsSetChannels = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "destructive",
      name: "collections_set_channels",
      summary: "Replace a collection's channel assignment; an empty list hides it everywhere.",
    }),
  )
  .input(collectionSetChannelsInputSchema)
  .output(z.object({ ok: z.literal(true), publicId: z.string(), channelIds: z.array(z.string()) }))

/** `admin.collections.setProducts`: replaces manual membership for all variants of each product. */
export const adminCollectionsSetProducts = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "destructive",
      name: "collections_set_products",
      summary: "Replace the products in a manual collection.",
    }),
  )
  .input(collectionSetProductsInputSchema)
  .output(collectionMembershipResultSchema)

/** `admin.collections.addProducts`: adds products to the manual membership. */
export const adminCollectionsAddProducts = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "write",
      name: "collections_add_products",
      summary: "Add products to a manual collection.",
    }),
  )
  .input(collectionSetProductsInputSchema)
  .output(collectionMembershipResultSchema)

/** `admin.collections.removeProducts`: removes products from the manual membership. */
export const adminCollectionsRemoveProducts = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "destructive",
      name: "collections_remove_products",
      summary: "Remove products from a manual collection.",
    }),
  )
  .input(collectionSetProductsInputSchema)
  .output(collectionMembershipResultSchema)

export const adminCollections = {
  list: adminCollectionsList,
  get: adminCollectionsGet,
  create: adminCollectionsCreate,
  update: adminCollectionsUpdate,
  duplicate: adminCollectionsDuplicate,
  delete: adminCollectionsDelete,
  move: adminCollectionsMove,
  setChannels: adminCollectionsSetChannels,
  setProducts: adminCollectionsSetProducts,
  addProducts: adminCollectionsAddProducts,
  removeProducts: adminCollectionsRemoveProducts,
}
