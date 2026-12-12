import { z } from "zod"
import { adminProcedure } from "../shared/adminProcedure"
import { agentTool } from "../shared/agentTool"

const appKindSchema = z.enum(["manifest", "private"])
const appStatusSchema = z.enum(["installing", "active", "uninstalled"])
const appId = z.string().min(1).max(64)

const appSchema = z.object({
  id: z.string(),
  appKey: z.string(),
  kind: appKindSchema,
  name: z.string(),
  manifestUrl: z.string().nullable(),
  appVersion: z.string().nullable(),
  permissions: z.array(z.string()),
  channelIds: z.array(z.number().int()).nullable(),
  tokenPrefix: z.string(),
  status: appStatusSchema,
  trusted: z.boolean(),
  agentToolsEnabled: z.boolean(),
  disabledAgentTools: z.array(z.string()),
  version: z.number().int(),
  createdAt: z.number().int(),
})

/** `admin.apps.list`: installations, newest first (`apps:read`). */
export const adminAppsList = adminProcedure("apps:read")
  .meta(
    agentTool({ risk: "read", summary: "List installed apps with their permissions and status." }),
  )
  .input(z.object({}))
  .output(z.object({ items: z.array(appSchema) }))

/** `admin.apps.installPrivate`: manifest-less app + one-time token (`apps:write`). */
export const adminAppsInstallPrivate = adminProcedure("apps:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Install a private app with a permission set; the API token is returned once.",
    }),
  )
  .input(
    z.object({
      name: z.string().min(1).max(100),
      // The permission list lives in core; this is a size cap, core rejects unknown names.
      permissions: z.array(z.string().max(100)).max(200),
      webhooks: z
        .array(z.object({ topic: z.string().min(1).max(100), url: z.string().min(1).max(2000) }))
        .max(20)
        .optional(),
    }),
  )
  .output(z.object({ app: appSchema, token: z.string(), webhookSecret: z.string().nullable() }))

/** `admin.apps.uninstall`: revokes the token and keeps the row as the audit actor (`apps:write`). */
export const adminAppsUninstall = adminProcedure("apps:write")
  .meta(
    agentTool({
      risk: "destructive",
      summary: "Uninstall an app: its token stops working immediately.",
    }),
  )
  .input(z.object({ id: appId }))
  .output(z.object({ ok: z.literal(true) }))

/** `admin.apps.sessionToken`: 60-second ES256 JWT for one app's embedded UI (`apps:read`). */
export const adminAppsSessionToken = adminProcedure("apps:read")
  .meta(
    agentTool({
      risk: "read",
      summary: "Issue a short-lived session token for an installed app's embedded admin UI.",
    }),
  )
  .input(z.object({ id: appId }))
  .output(z.object({ token: z.string(), expiresAt: z.number().int() }))

/** `admin.apps.resumeWebhooks`: clears the suspension after consecutive delivery failures (`apps:write`). */
export const adminAppsResumeWebhooks = adminProcedure("apps:write")
  .meta(
    agentTool({
      risk: "write",
      summary: "Resume an app's suspended webhook deliveries and reset its failure counter.",
    }),
  )
  .input(z.object({ id: appId }))
  .output(z.object({ ok: z.literal(true) }))

export const adminApps = {
  list: adminAppsList,
  installPrivate: adminAppsInstallPrivate,
  uninstall: adminAppsUninstall,
  sessionToken: adminAppsSessionToken,
  resumeWebhooks: adminAppsResumeWebhooks,
}
