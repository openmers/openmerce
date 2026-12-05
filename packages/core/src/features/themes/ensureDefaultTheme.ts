import {
  channels,
  channelThemes,
  PUBLIC_ID_PREFIXES,
  themeBuilds,
  themeSettings,
  themes,
} from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import type { Platform } from "../../platform"
import { newPublicId } from "../ids"
import {
  DEFAULT_SHELL_VERSION,
  DEFAULT_THEME_COMMIT,
  DEFAULT_THEME_NAME,
  DEFAULT_THEME_OUTPUT,
} from "./types"

export type EnsureDefaultThemeResult = {
  themePublicId: string
  buildPublicId: string
} | null

const themeIdOf = (publicId: string) =>
  sql`(SELECT ${themes.id} FROM ${themes} WHERE ${themes.publicId} = ${publicId})`
const buildIdOf = (publicId: string) =>
  sql`(SELECT ${themeBuilds.id} FROM ${themeBuilds} WHERE ${themeBuilds.publicId} = ${publicId})`

/**
 * A fresh channel must have a published theme. Runs after channel creation: reuses the built-in
 * default theme and its ready build across channels, then adds this channel's settings row and
 * pointer. Idempotent: an existing `channel_themes` row returns immediately.
 */
export async function ensureDefaultTheme(
  p: Pick<Platform, "db" | "atomic">,
  channelPublicId: string,
  now: number,
): Promise<EnsureDefaultThemeResult> {
  const [channel] = await p.db
    .select({ id: channels.id })
    .from(channels)
    .where(eq(channels.publicId, channelPublicId))
    .limit(1)
  if (!channel) return null

  const [existing] = await p.db
    .select({ channelId: channelThemes.channelId })
    .from(channelThemes)
    .where(eq(channelThemes.channelId, channel.id))
    .limit(1)
  if (existing) {
    const [pointed] = await p.db
      .select({ themePublicId: themes.publicId, buildPublicId: themeBuilds.publicId })
      .from(channelThemes)
      .innerJoin(themeBuilds, eq(channelThemes.themeBuildId, themeBuilds.id))
      .innerJoin(themes, eq(themeBuilds.themeId, themes.id))
      .where(eq(channelThemes.channelId, channel.id))
      .limit(1)
    return pointed ?? null
  }

  const [theme] = await p.db
    .select()
    .from(themes)
    .where(and(eq(themes.source, "builtin"), eq(themes.status, "active")))
    .limit(1)
  const themePublicId = theme?.publicId ?? newPublicId(PUBLIC_ID_PREFIXES.themes)
  const themeId = theme?.id ?? themeIdOf(themePublicId)

  let build: typeof themeBuilds.$inferSelect | undefined
  if (theme) {
    const [ready] = await p.db
      .select()
      .from(themeBuilds)
      .where(and(eq(themeBuilds.themeId, theme.id), eq(themeBuilds.state, "ready")))
      .limit(1)
    build = ready
  }
  const buildPublicId = build?.publicId ?? newPublicId(PUBLIC_ID_PREFIXES.theme_builds)
  const buildId = build ? sql`${build.id}` : buildIdOf(buildPublicId)

  const statements = []
  if (!theme) {
    statements.push(
      p.db
        .insert(themes)
        .values({
          publicId: themePublicId,
          name: DEFAULT_THEME_NAME,
          source: "builtin",
          status: "active",
          autoPublish: false,
          createdAt: now,
          updatedAt: now,
        })
        .toSQL(),
    )
  }
  if (!build) {
    statements.push(
      p.db
        .insert(themeBuilds)
        .values({
          publicId: buildPublicId,
          themeId,
          commitSha: DEFAULT_THEME_COMMIT,
          state: "ready",
          outputRef: DEFAULT_THEME_OUTPUT,
          shellVersion: DEFAULT_SHELL_VERSION,
          createdAt: now,
          finishedAt: now,
        })
        .toSQL(),
    )
  }
  statements.push(
    p.db
      .insert(themeSettings)
      .values({
        channelId: channel.id,
        themeId,
        settings: {},
        draft: null,
        version: 0,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: [themeSettings.channelId, themeSettings.themeId] })
      .toSQL(),
  )
  statements.push(
    p.db
      .insert(channelThemes)
      .values({
        channelId: channel.id,
        themeBuildId: buildId,
        previousBuildId: null,
        publishedAt: now,
        publishedByAdminId: null,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: channelThemes.channelId })
      .toSQL(),
  )
  await p.atomic(statements)
  return { themePublicId, buildPublicId }
}
