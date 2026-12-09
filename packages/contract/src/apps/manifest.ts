import { z } from "zod"

const httpsUrl = z
  .url()
  .max(2048)
  .refine((value) => value.startsWith("https://"), "Must be an https URL.")

export const APP_EXTENSION_POINTS = [
  "nav.page",
  "order.details.panel",
  "product.details.panel",
  "customer.details.panel",
  "settings.page",
] as const

export const APP_SYNC_HOOKS = ["shipping_rates", "payment", "tax"] as const

export const APP_TOOL_MAX_COUNT = 20

export const appAgentToolSchema = z
  .object({
    name: z.string().regex(/^[a-z][a-z0-9_]{0,47}$/),
    description: z.string().min(1).max(500),
    risk: z.enum(["read", "external", "money"]).default("external"),
    // A strict object schema: unknown input fields must be rejected.
    inputSchema: z
      .object({ type: z.literal("object"), additionalProperties: z.literal(false) })
      .loose(),
    url: httpsUrl,
  })
  .strict()

/** The manifest an external app serves; `app-sdk` and the CLI validator use this same schema. */
export const appManifestSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
    name: z.string().min(1).max(80),
    version: z.string().regex(/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/),
    registerUrl: httpsUrl,
    permissions: z
      .array(z.string().regex(/^[a-z_]+:[a-z_]+$/))
      .max(100)
      .default([]),
    webhooks: z
      .array(z.object({ event: z.string().min(1).max(80), url: httpsUrl }).strict())
      .max(50)
      .default([]),
    syncHooks: z
      .array(z.object({ kind: z.enum(APP_SYNC_HOOKS), url: httpsUrl }).strict())
      .max(3)
      .default([]),
    extensions: z
      .array(
        z
          .object({
            point: z.enum(APP_EXTENSION_POINTS),
            url: httpsUrl,
            title: z.string().min(1).max(60),
          })
          .strict(),
      )
      .max(20)
      .default([]),
    agentTools: z
      .array(appAgentToolSchema)
      .max(APP_TOOL_MAX_COUNT)
      .default([])
      .refine(
        (tools) => new Set(tools.map((tool) => tool.name)).size === tools.length,
        "Tool names must be unique.",
      ),
  })
  .strict()

export type AppManifest = z.infer<typeof appManifestSchema>
