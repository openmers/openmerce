import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Admin facets surface: facets and facet values are identified by their externally visible `code`;
// values additionally by their parent facet's `code`. There is no `public_id` or version column.

const codeSchema = z.string().trim().min(1).max(64)
const translationSchema = z.object({
  lang: z.string().trim().min(1).max(16),
  name: z.string().trim().min(1).max(200),
})
const translationsSchema = z.array(translationSchema).min(1).max(50)
const channelIdsSchema = z.array(z.string().min(1).max(64)).max(100)

const storedTranslationSchema = z.object({ lang: z.string(), name: z.string() })

const facetPatchSchema = z.object({
  code: codeSchema.optional(),
  private: z.boolean().optional(),
  /** Full replacement of the translation set. */
  translations: translationsSchema.optional(),
})

/** Input of `admin.facets.create`; exported so clients validate forms with the same rules. */
export const facetCreateInputSchema = z.object({
  code: codeSchema,
  private: z.boolean().optional(),
  translations: translationsSchema,
})

/** Input of `admin.facets.update`; the code identifies the facet and may also change. */
export const facetUpdateInputSchema = z.object({
  code: codeSchema,
  patch: facetPatchSchema,
})

export const facetSetChannelsInputSchema = z.object({
  code: codeSchema,
  channelIds: channelIdsSchema,
})

export const facetValueCreateInputSchema = z.object({
  facetCode: codeSchema,
  code: codeSchema,
  translations: translationsSchema,
})

export const facetValueUpdateInputSchema = z.object({
  facetCode: codeSchema,
  code: codeSchema,
  patch: z.object({
    code: codeSchema.optional(),
    translations: translationsSchema.optional(),
  }),
})

export const facetValueSetChannelsInputSchema = z.object({
  facetCode: codeSchema,
  code: codeSchema,
  channelIds: channelIdsSchema,
})

const facetBaseSchema = z.object({
  code: z.string(),
  private: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const facetValueDetailSchema = z.object({
  code: z.string(),
  translations: z.array(storedTranslationSchema),
  channelIds: z.array(z.string()),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const facetDetailSchema = facetBaseSchema.extend({
  translations: z.array(storedTranslationSchema),
  channelIds: z.array(z.string()),
  values: z.array(facetValueDetailSchema),
})

const facetWriteResultSchema = z.object({ ok: z.literal(true), code: z.string() })
const facetValueWriteResultSchema = z.object({
  ok: z.literal(true),
  facetCode: z.string(),
  code: z.string(),
})

/** `admin.facets.list`: cursor-paginated facets linked to the request channel or to none. */
export const adminFacetsList = adminProcedure("products:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "List facets of the current channel and facets with no channel.",
    }),
  )
  .input(
    cursorInputSchema.extend({
      private: z.boolean().optional(),
      q: z.string().trim().max(100).optional(),
    }),
  )
  .output(pageSchema(facetBaseSchema))

/** `admin.facets.get`: one facet with its translations, channels and values. */
export const adminFacetsGet = adminProcedure("products:read")
  .meta(agentTool({ risk: "read", summary: "Read one facet with its translations and values." }))
  .input(z.object({ code: codeSchema }))
  .output(facetDetailSchema)

/** `admin.facets.create`: linked to the caller's channel by default. */
export const adminFacetsCreate = adminProcedure("products:write")
  .meta(agentTool({ risk: "write", summary: "Create a facet with its translations." }))
  .input(facetCreateInputSchema)
  .output(facetWriteResultSchema)

/** `admin.facets.update`: changes the code, the private flag or the translation set. */
export const adminFacetsUpdate = adminProcedure("products:write")
  .meta(
    agentTool({ risk: "write", summary: "Update a facet's code, private flag or translations." }),
  )
  .input(facetUpdateInputSchema)
  .output(facetWriteResultSchema)

/** `admin.facets.delete`: refuses a facet whose values products or variants still use. */
export const adminFacetsDelete = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Delete an unused facet; remove it from products and variants first.",
    }),
  )
  .input(z.object({ code: codeSchema }))
  .output(facetWriteResultSchema)

/** `admin.facets.setChannels`: replaces the whole set; an empty list makes it visible nowhere. */
export const adminFacetsSetChannels = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "destructive",
      name: "facets_set_channels",
      summary: "Replace a facet's channel assignment; an empty list hides it everywhere.",
    }),
  )
  .input(facetSetChannelsInputSchema)
  .output(z.object({ ok: z.literal(true), code: z.string(), channelIds: z.array(z.string()) }))

/** `admin.facets.values.create`: a value under an existing facet, linked to the caller's and the default channel. */
export const adminFacetValuesCreate = adminProcedure("products:write")
  .meta(agentTool({ risk: "write", summary: "Create a facet value with its translations." }))
  .input(facetValueCreateInputSchema)
  .output(facetValueWriteResultSchema)

/** `admin.facets.values.update`: changes the value code or its translation set. */
export const adminFacetValuesUpdate = adminProcedure("products:write")
  .meta(agentTool({ risk: "write", summary: "Update a facet value's code or translations." }))
  .input(facetValueUpdateInputSchema)
  .output(facetValueWriteResultSchema)

/** `admin.facets.values.delete`: refuses a value products or variants still use. */
export const adminFacetValuesDelete = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Delete an unused facet value; remove it from products and variants first.",
    }),
  )
  .input(z.object({ facetCode: codeSchema, code: codeSchema }))
  .output(facetValueWriteResultSchema)

/** `admin.facets.values.setChannels`: replaces the value's channel set; empty hides it everywhere. */
export const adminFacetValuesSetChannels = adminProcedure("products:write")
  .meta(
    agentTool({
      risk: "destructive",
      name: "facets_values_set_channels",
      summary: "Replace a facet value's channel assignment; an empty list hides it everywhere.",
    }),
  )
  .input(facetValueSetChannelsInputSchema)
  .output(
    z.object({
      ok: z.literal(true),
      facetCode: z.string(),
      code: z.string(),
      channelIds: z.array(z.string()),
    }),
  )

export const adminFacets = {
  list: adminFacetsList,
  get: adminFacetsGet,
  create: adminFacetsCreate,
  update: adminFacetsUpdate,
  delete: adminFacetsDelete,
  setChannels: adminFacetsSetChannels,
  values: {
    create: adminFacetValuesCreate,
    update: adminFacetValuesUpdate,
    delete: adminFacetValuesDelete,
    setChannels: adminFacetValuesSetChannels,
  },
}
