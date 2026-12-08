import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"
import { cursorInputSchema, pageSchema } from "../shared/pagination"

// Manual/imported redirects per channel. A redirect is identified by its `fromPath` within the request
// channel; there is no `public_id`. Reads and writes follow `settings:read` / `settings:write`.

const pathSchema = z.string().trim().min(1).max(500)
const statusSchema = z.union([z.literal(301), z.literal(302)])
const sourceSchema = z.enum(["manual", "import", "auto"])

const redirectItemSchema = z.object({
  fromPath: z.string(),
  toPath: z.string(),
  status: statusSchema,
  source: sourceSchema,
  hits: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
})

const importRowSchema = z.object({
  fromPath: pathSchema,
  toPath: pathSchema,
  status: statusSchema.optional(),
})

const importResultSchema = z.object({
  index: z.number().int().nonnegative(),
  fromPath: z.string(),
  status: z.enum(["created", "skipped"]),
  reason: z.string().max(500).optional(),
})

/** `admin.redirects.list`: cursor page of the request channel's redirects. */
export const adminRedirectsList = adminProcedure("settings:read")
  .meta(agentTool({ risk: "read", summary: "List the current channel's URL redirects." }))
  .input(cursorInputSchema.extend({ q: z.string().trim().min(1).max(200).optional() }))
  .output(pageSchema(redirectItemSchema))

/** `admin.redirects.create`: a manual redirect on the caller's channel; chains are collapsed. */
export const adminRedirectsCreate = adminProcedure("settings:write")
  .meta(agentTool({ risk: "write", summary: "Create a 301/302 redirect for the current channel." }))
  .input(
    z.object({
      fromPath: pathSchema,
      toPath: pathSchema,
      status: statusSchema.optional(),
      source: sourceSchema.optional(),
    }),
  )
  .output(
    z.object({
      ok: z.literal(true),
      fromPath: z.string(),
      toPath: z.string(),
      status: statusSchema,
    }),
  )

/** `admin.redirects.delete`: removes one redirect of the request channel by its source path. */
export const adminRedirectsDelete = adminProcedure("settings:write")
  .meta(agentTool({ risk: "destructive", summary: "Delete a redirect by its source path." }))
  .input(z.object({ fromPath: pathSchema }))
  .output(z.object({ ok: z.literal(true), fromPath: z.string() }))

/** `admin.redirects.import`: up to 1000 rows, one created/skipped result per row. */
export const adminRedirectsImport = adminProcedure("settings:write")
  .meta(agentTool({ risk: "write", summary: "Import up to 1000 redirects; per-row results." }))
  .input(z.object({ items: z.array(importRowSchema).min(1).max(1000) }))
  .output(
    z.object({
      items: z.array(importResultSchema),
      created: z.number().int().nonnegative(),
      skipped: z.number().int().nonnegative(),
    }),
  )

export const adminRedirects = {
  list: adminRedirectsList,
  create: adminRedirectsCreate,
  delete: adminRedirectsDelete,
  import: adminRedirectsImport,
}
