import { sql } from "drizzle-orm"
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { adminUsers } from "./admin-auth"
import { createdAt, publicId, updatedAt } from "./columns"

// 01-cekirdek-isletme.md `app_installations` (0028 in the roadmap, first slice here): third-party and
// private app records. Webhook subscriptions, extensions and agent tools live inside `manifest`.

export const appKinds = ["manifest", "private"] as const
export const appStatuses = ["installing", "active", "uninstalled"] as const

export const appInstallations = sqliteTable(
  "app_installations",
  {
    id: integer("id").primaryKey(),
    publicId: publicId(),
    // Manifest `id` (reverse domain) or `private.<public_id>` for private apps.
    appKey: text("app_key").notNull(),
    kind: text("kind", { enum: appKinds }).notNull(),
    name: text("name").notNull(),
    manifestUrl: text("manifest_url"),
    appVersion: text("app_version"),
    // Last approved manifest, or the equivalent generated from the private app form.
    manifest: text("manifest", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    // A newer version whose permissions/tools/risk expanded; waits for approval.
    pendingManifest: text("pending_manifest", { mode: "json" }).$type<Record<string, unknown>>(),
    permissions: text("permissions", { mode: "json" }).$type<string[]>().notNull(),
    // NULL = all channels.
    channelIds: text("channel_ids", { mode: "json" }).$type<number[]>(),
    tokenPrefix: text("token_prefix").notNull(),
    // SHA-256 hex digest only; the plain token is shown once at install.
    tokenHash: text("token_hash").notNull(),
    tokenLastUsedAt: integer("token_last_used_at"),
    status: text("status", { enum: appStatuses }).notNull(),
    webhooksSuspendedAt: integer("webhooks_suspended_at"),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    // `read` agent tools may run without approval only when trusted.
    trusted: integer("trusted", { mode: "boolean" }).notNull().default(false),
    agentToolsEnabled: integer("agent_tools_enabled", { mode: "boolean" }).notNull().default(true),
    disabledAgentTools: text("disabled_agent_tools", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    installedByAdminId: integer("installed_by_admin_id")
      .notNull()
      .references(() => adminUsers.id),
    uninstalledAt: integer("uninstalled_at"),
    version: integer("version").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("app_installations_public_id_uq").on(t.publicId),
    uniqueIndex("app_installations_token_hash_uq").on(t.tokenHash),
    // One installation per app key; an uninstalled row stays as the audit actor.
    uniqueIndex("app_installations_app_key_uq")
      .on(t.appKey)
      .where(sql`${t.status} <> 'uninstalled'`),
    index("app_installations_status_idx").on(t.status),
    check("app_installations_kind_ck", sql`${t.kind} IN ('manifest', 'private')`),
    check(
      "app_installations_status_ck",
      sql`${t.status} IN ('installing', 'active', 'uninstalled')`,
    ),
    check("app_installations_permissions_ck", sql`json_type(${t.permissions}) = 'array'`),
    check(
      "app_installations_channel_ids_ck",
      sql`${t.channelIds} IS NULL OR json_type(${t.channelIds}) = 'array'`,
    ),
    check("app_installations_disabled_tools_ck", sql`json_type(${t.disabledAgentTools}) = 'array'`),
    check("app_installations_failures_ck", sql`${t.consecutiveFailures} >= 0`),
    check("app_installations_version_ck", sql`${t.version} >= 0`),
  ],
)
