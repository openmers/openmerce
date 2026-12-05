import { sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"
import { adminUsers } from "./admin-auth"
import { channels } from "./channels"
import { createdAt, publicId, updatedAt } from "./columns"

// 03-b2b-istemci-genisletme.md D (`themes`, `theme_builds`, `theme_settings`, `channel_themes`).
// The published build is a pointer in `channel_themes`; publish = conditional pointer swap.

export const themeSources = ["builtin", "github"] as const
export const themeStatuses = ["active", "archived"] as const
export const themeBuildStates = ["queued", "building", "ready", "failed"] as const

export const themes = sqliteTable(
  "themes",
  {
    id: integer("id").primaryKey(),
    publicId: publicId(),
    name: text("name").notNull(),
    source: text("source", { enum: themeSources }).notNull(),
    repo: text("repo"),
    branch: text("branch"),
    githubInstallationId: integer("github_installation_id"),
    status: text("status", { enum: themeStatuses }).notNull().default("active"),
    autoPublish: integer("auto_publish", { mode: "boolean" }).notNull().default(false),
    sourceDigest: text("source_digest"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("themes_public_id_uq").on(t.publicId),
    // Push webhook looks up the connected branch.
    index("themes_repo_branch_idx").on(t.githubInstallationId, t.repo, t.branch),
    check("themes_source_ck", sql`${t.source} IN ('builtin', 'github')`),
    check("themes_status_ck", sql`${t.status} IN ('active', 'archived')`),
  ],
)

export const themeBuilds = sqliteTable(
  "theme_builds",
  {
    id: integer("id").primaryKey(),
    publicId: publicId(),
    themeId: integer("theme_id")
      .notNull()
      .references(() => themes.id),
    commitSha: text("commit_sha").notNull(),
    integrityDigest: text("integrity_digest"),
    state: text("state", { enum: themeBuildStates }).notNull(),
    // Build log lives outside the row (R2/local key).
    logRef: text("log_ref"),
    // Worker version id or local directory.
    outputRef: text("output_ref"),
    shellVersion: text("shell_version").notNull(),
    // Per-page JS/CSS bytes and image hint audit.
    sizeReport: text("size_report", { mode: "json" }).$type<Record<string, unknown>>(),
    // Dropped out of Cloudflare's last 100 versions; annotated, not a state.
    expiredAt: integer("expired_at"),
    createdByAdminId: integer("created_by_admin_id").references(() => adminUsers.id),
    createdAt: createdAt(),
    finishedAt: integer("finished_at"),
  },
  (t) => [
    uniqueIndex("theme_builds_public_id_uq").on(t.publicId),
    index("theme_builds_theme_created_idx").on(t.themeId, t.createdAt),
    index("theme_builds_state_idx").on(t.state),
    check("theme_builds_state_ck", sql`${t.state} IN ('queued', 'building', 'ready', 'failed')`),
    check(
      "theme_builds_size_report_ck",
      sql`${t.sizeReport} IS NULL OR json_type(${t.sizeReport}) = 'object'`,
    ),
  ],
)

export const themeSettings = sqliteTable(
  "theme_settings",
  {
    channelId: integer("channel_id")
      .notNull()
      .references(() => channels.id),
    themeId: integer("theme_id")
      .notNull()
      .references(() => themes.id),
    // Published settings (JSON).
    settings: text("settings", { mode: "json" })
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'`),
    // Draft settings; NULL = no draft.
    draft: text("draft", { mode: "json" }).$type<Record<string, unknown>>(),
    version: integer("version").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Composite natural key.
    primaryKey({ columns: [t.channelId, t.themeId] }),
    check("theme_settings_published_ck", sql`json_type(${t.settings}) = 'object'`),
    check("theme_settings_draft_ck", sql`${t.draft} IS NULL OR json_type(${t.draft}) = 'object'`),
    check("theme_settings_version_ck", sql`${t.version} >= 0`),
  ],
)

export const channelThemes = sqliteTable(
  "channel_themes",
  {
    channelId: integer("channel_id")
      .primaryKey()
      .references(() => channels.id),
    themeBuildId: integer("theme_build_id")
      .notNull()
      .references(() => themeBuilds.id),
    previousBuildId: integer("previous_build_id").references(() => themeBuilds.id),
    publishedAt: integer("published_at").notNull(),
    publishedByAdminId: integer("published_by_admin_id").references(() => adminUsers.id),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("channel_themes_previous_idx").on(t.previousBuildId),
    check(
      "channel_themes_previous_ck",
      sql`${t.previousBuildId} IS NULL OR ${t.previousBuildId} <> ${t.themeBuildId}`,
    ),
  ],
)
