import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

// Admin theme surface (roadmap 03 §34 storage slice): state, draft/published settings,
// publish a ready build and one-step rollback. Import/build/render are outside this slice.

const idSchema = z.string().min(1).max(64)
const channelIdSchema = idSchema.optional()
const jsonObject = z.record(z.string(), z.unknown())

const themeSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    source: z.enum(["builtin", "github"]),
    status: z.enum(["active", "archived"]),
  })
  .nullable()

const buildSchema = z
  .object({
    id: z.string(),
    commitSha: z.string(),
    state: z.enum(["queued", "building", "ready", "failed"]),
    shellVersion: z.string(),
    createdAt: z.number().int(),
  })
  .nullable()

const stateSchema = z.object({
  theme: themeSchema,
  publishedBuild: buildSchema,
  previousBuild: buildSchema,
  settings: z.object({
    draft: jsonObject.nullable(),
    published: jsonObject,
    version: z.number().int(),
  }),
})

/** `admin.themes.state`: live build, previous build and the settings document for a channel. */
export const adminThemesState = adminProcedure("themes:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "Read a channel's published theme build, rollback target and theme settings.",
    }),
  )
  .input(z.object({ channelId: channelIdSchema }))
  .output(stateSchema)

/** `admin.themes.saveDraftSettings`: saves the draft only; published settings and build stay live. */
export const adminThemesSaveDraftSettings = adminProcedure("themes:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Save draft theme settings for a channel (published settings are unchanged).",
    }),
  )
  .input(
    z.object({
      channelId: channelIdSchema,
      themeId: idSchema,
      settings: jsonObject,
      expectedVersion: z.number().int().min(0),
    }),
  )
  .output(z.object({ version: z.number().int() }))

/** `admin.themes.publishSettings`: copies the draft over the published settings. */
export const adminThemesPublishSettings = adminProcedure("themes:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Publish the saved draft theme settings, replacing the live settings.",
    }),
  )
  .input(
    z.object({
      channelId: channelIdSchema,
      themeId: idSchema,
      expectedVersion: z.number().int().min(0),
    }),
  )
  .output(z.object({ version: z.number().int() }))

/** `admin.themes.publishBuild`: points the channel at one `ready` build. */
export const adminThemesPublishBuild = adminProcedure("themes:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary:
        "Publish a ready theme build to a channel; the current build becomes the rollback target.",
    }),
  )
  .input(
    z.object({
      channelId: channelIdSchema,
      buildId: idSchema,
      expectedVersion: z.number().int().min(0),
    }),
  )
  .output(z.object({ version: z.number().int() }))

/** `admin.themes.rollback`: returns the channel to its previous build. */
export const adminThemesRollback = adminProcedure("themes:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Roll a channel back to its previous theme build.",
    }),
  )
  .input(z.object({ channelId: channelIdSchema }))
  .output(z.object({ ok: z.literal(true) }))

export const adminThemes = {
  state: adminThemesState,
  saveDraftSettings: adminThemesSaveDraftSettings,
  publishSettings: adminThemesPublishSettings,
  publishBuild: adminThemesPublishBuild,
  rollback: adminThemesRollback,
}
