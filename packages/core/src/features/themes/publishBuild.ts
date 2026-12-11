import { channelThemes, themeBuilds, themeSettings } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import type { Platform } from "../../platform"
import { auditStatement } from "../audit"
import { currentThemeId } from "./queries/themeState"
import type { ThemeActor } from "./types"
import { ThemeError } from "./types"

export type PublishBuildInput = {
  channelId: number
  buildPublicId: string
  /** The settings version the caller saw; a stale value is CONFLICT. */
  expectedVersion: number
  actor: ThemeActor
  requestId?: string
}

/** `EXISTS` guards tie every statement to the state the caller read. */
function settingsVersionIs(channelId: number, themeId: number, version: number) {
  return sql`EXISTS (SELECT 1 FROM ${themeSettings}
    WHERE ${themeSettings.channelId} = ${channelId}
      AND ${themeSettings.themeId} = ${themeId}
      AND ${themeSettings.version} = ${version})`
}

function pointerIs(channelId: number, buildId: number) {
  return sql`EXISTS (SELECT 1 FROM ${channelThemes}
    WHERE ${channelThemes.channelId} = ${channelId}
      AND ${channelThemes.themeBuildId} = ${buildId})`
}

/**
 * One `atomic()`: point `channel_themes` at a ready build of the channel's theme, move the old
 * build to `previous_build_id`, bump the settings version and write the audit row. Non-ready,
 * expired or foreign-theme builds are rejected; a stale expected version or a lost pointer race
 * is CONFLICT.
 *
 * Statement order matters: the version bump is guarded by the pointer the caller saw, and the
 * pointer swap is guarded by the new version. A stale version or a moved pointer therefore
 * leaves both untouched (all or nothing).
 */
export async function publishBuild(
  p: Pick<Platform, "db" | "atomic">,
  input: PublishBuildInput,
  now: number,
): Promise<{ version: number }> {
  const current = await currentThemeId(p, input.channelId)

  const [build] = await p.db
    .select()
    .from(themeBuilds)
    .where(eq(themeBuilds.publicId, input.buildPublicId))
    .limit(1)
  if (!build) throw new ThemeError("NOT_FOUND", `build not found: ${input.buildPublicId}`)
  if (build.themeId !== current.themeId) {
    throw new ThemeError("INVALID_INPUT", "build does not belong to this channel's theme")
  }
  if (build.state !== "ready" || build.expiredAt !== null) {
    throw new ThemeError("BUILD_NOT_READY", `build is not publishable: ${build.state}`)
  }

  const nextVersion = input.expectedVersion + 1
  const bump = p.db
    .update(themeSettings)
    .set({ version: sql`${themeSettings.version} + 1`, updatedAt: now })
    .where(
      and(
        eq(themeSettings.channelId, input.channelId),
        eq(themeSettings.themeId, current.themeId),
        eq(themeSettings.version, input.expectedVersion),
        pointerIs(input.channelId, current.buildId),
      ),
    )
    .toSQL()
  const pointer = p.db
    .update(channelThemes)
    .set({
      themeBuildId: build.id,
      previousBuildId: current.buildId,
      publishedAt: now,
      publishedByAdminId: input.actor.type === "admin" ? (input.actor.id ?? null) : null,
      updatedAt: now,
    })
    .where(
      and(
        eq(channelThemes.channelId, input.channelId),
        eq(channelThemes.themeBuildId, current.buildId),
        settingsVersionIs(input.channelId, current.themeId, nextVersion),
      ),
    )
    .toSQL()
  const audit = auditStatement(
    p.db,
    {
      actor: input.actor,
      action: "themes:publish_build",
      entityType: "theme_build",
      entityPublicId: build.publicId,
      channelId: input.channelId,
      requestId: input.requestId,
      before: { publishedBuildId: current.buildPublicId },
      after: { publishedBuildId: build.publicId, previousBuildId: current.buildPublicId },
    },
    now,
    and(
      settingsVersionIs(input.channelId, current.themeId, nextVersion),
      pointerIs(input.channelId, build.id),
    ),
  )

  const [bumpRows = 0, pointerRows = 0] = await p.atomic([bump, pointer, audit])
  if (bumpRows === 0 || pointerRows === 0) {
    throw new ThemeError("CONFLICT", "theme or settings changed concurrently")
  }
  return { version: nextVersion }
}
