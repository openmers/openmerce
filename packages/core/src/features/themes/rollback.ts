import { channelThemes, themeBuilds } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import type { Platform } from "../../platform"
import { auditStatement } from "../audit"
import type { ThemeActor } from "./types"
import { ThemeError } from "./types"

export type RollbackInput = {
  channelId: number
  actor: ThemeActor
  requestId?: string
}

/**
 * One conditional pointer swap: publish the stored previous build and keep the build it replaces
 * as the new previous one. No previous build is NO_PREVIOUS_BUILD; a concurrent publish that moved
 * the pointer first is CONFLICT. The settings version does not change (the document did not).
 */
export async function rollback(
  p: Pick<Platform, "db" | "atomic">,
  input: RollbackInput,
  now: number,
): Promise<{ ok: true }> {
  const [link] = await p.db
    .select()
    .from(channelThemes)
    .where(eq(channelThemes.channelId, input.channelId))
    .limit(1)
  if (!link) throw new ThemeError("NOT_FOUND", "kanalın teması yok")
  if (link.previousBuildId === null) {
    throw new ThemeError("NO_PREVIOUS_BUILD", "geri alınacak önceki derleme yok")
  }

  const [previous] = await p.db
    .select()
    .from(themeBuilds)
    .where(eq(themeBuilds.id, link.previousBuildId))
    .limit(1)
  if (!previous) throw new ThemeError("NO_PREVIOUS_BUILD", "önceki derleme bulunamadı")
  if (previous.state !== "ready" || previous.expiredAt !== null) {
    throw new ThemeError("BUILD_NOT_READY", "önceki derleme yayınlanabilir değil")
  }
  const [current] = await p.db
    .select({ publicId: themeBuilds.publicId })
    .from(themeBuilds)
    .where(eq(themeBuilds.id, link.themeBuildId))
    .limit(1)

  const where = and(
    eq(channelThemes.channelId, input.channelId),
    eq(channelThemes.themeBuildId, link.themeBuildId),
  )
  const update = p.db
    .update(channelThemes)
    .set({
      themeBuildId: previous.id,
      previousBuildId: link.themeBuildId,
      publishedAt: now,
      publishedByAdminId: input.actor.type === "admin" ? (input.actor.id ?? null) : null,
      updatedAt: now,
    })
    .where(where)
    .toSQL()
  const audit = auditStatement(
    p.db,
    {
      actor: input.actor,
      action: "themes:rollback",
      entityType: "theme_build",
      entityPublicId: previous.publicId,
      channelId: input.channelId,
      requestId: input.requestId,
      before: { publishedBuildId: current?.publicId ?? null },
      after: { publishedBuildId: previous.publicId, previousBuildId: current?.publicId ?? null },
    },
    now,
    sql`EXISTS (SELECT 1 FROM ${channelThemes}
      WHERE ${channelThemes.channelId} = ${input.channelId}
        AND ${channelThemes.themeBuildId} = ${previous.id})`,
  )
  const [rows = 0] = await p.atomic([update, audit])
  if (rows === 0) {
    throw new ThemeError("CONFLICT", "tema işaretçisi başkası tarafından değişti")
  }
  return { ok: true }
}
