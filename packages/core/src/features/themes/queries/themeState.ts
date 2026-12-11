import { channelThemes, themeBuilds, themeSettings, themes } from "@openmers/db"
import { and, eq } from "drizzle-orm"
import type { Platform } from "../../../platform"
import type { ThemeBuildView, ThemeState } from "../types"
import { ThemeError } from "../types"

const buildColumns = {
  id: themeBuilds.publicId,
  commitSha: themeBuilds.commitSha,
  state: themeBuilds.state,
  shellVersion: themeBuilds.shellVersion,
  createdAt: themeBuilds.createdAt,
}

const empty: ThemeState = {
  theme: null,
  publishedBuild: null,
  previousBuild: null,
  settings: { draft: null, published: {}, version: 0 },
}

/**
 * The channel's theme pointer, the build it points at, the previous build and the settings
 * document (draft + published + version). An uninitialised channel returns an empty state.
 */
export async function themeState(p: Pick<Platform, "db">, channelId: number): Promise<ThemeState> {
  const [link] = await p.db
    .select()
    .from(channelThemes)
    .where(eq(channelThemes.channelId, channelId))
    .limit(1)
  if (!link) return empty

  const [published] = await p.db
    .select({
      theme: themes,
      build: buildColumns,
    })
    .from(themeBuilds)
    .innerJoin(themes, eq(themeBuilds.themeId, themes.id))
    .where(eq(themeBuilds.id, link.themeBuildId))
    .limit(1)
  if (!published) return empty

  let previousBuild: ThemeBuildView | null = null
  if (link.previousBuildId !== null) {
    const [previous] = await p.db
      .select(buildColumns)
      .from(themeBuilds)
      .where(eq(themeBuilds.id, link.previousBuildId))
      .limit(1)
    previousBuild = previous ?? null
  }

  const [settings] = await p.db
    .select({
      settings: themeSettings.settings,
      draft: themeSettings.draft,
      version: themeSettings.version,
    })
    .from(themeSettings)
    .where(
      and(eq(themeSettings.channelId, channelId), eq(themeSettings.themeId, published.theme.id)),
    )
    .limit(1)

  return {
    theme: {
      id: published.theme.publicId,
      name: published.theme.name,
      source: published.theme.source,
      status: published.theme.status,
    },
    publishedBuild: published.build,
    previousBuild,
    settings: {
      draft: settings?.draft ?? null,
      published: settings?.settings ?? {},
      version: settings?.version ?? 0,
    },
  }
}

/** The theme the channel currently publishes; NOT_FOUND when the pointer is missing. */
export async function currentThemeId(
  p: Pick<Platform, "db">,
  channelId: number,
): Promise<{ themeId: number; buildId: number; buildPublicId: string }> {
  const [row] = await p.db
    .select({
      themeId: themeBuilds.themeId,
      buildId: themeBuilds.id,
      buildPublicId: themeBuilds.publicId,
    })
    .from(channelThemes)
    .innerJoin(themeBuilds, eq(channelThemes.themeBuildId, themeBuilds.id))
    .where(eq(channelThemes.channelId, channelId))
    .limit(1)
  if (!row) throw new ThemeError("NOT_FOUND", "channel has no theme")
  return row
}

/** The requested theme must be the channel's currently published theme; else CONFLICT. */
export async function resolveThemeId(
  p: Pick<Platform, "db">,
  channelId: number,
  themePublicId: string,
): Promise<number> {
  const [theme] = await p.db
    .select({ id: themes.id })
    .from(themes)
    .where(eq(themes.publicId, themePublicId))
    .limit(1)
  if (!theme) throw new ThemeError("NOT_FOUND", `theme not found: ${themePublicId}`)
  const current = await currentThemeId(p, channelId)
  if (current.themeId !== theme.id) {
    throw new ThemeError("CONFLICT", "theme is not the channel's published theme")
  }
  return theme.id
}
