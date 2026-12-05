import { themeSettings } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import type { Platform } from "../../platform"
import { auditStatement } from "../audit"
import { resolveThemeId } from "./queries/themeState"
import type { ThemeActor } from "./types"
import { assertSettingsObject, ThemeError } from "./types"

export type SaveDraftInput = {
  channelId: number
  themePublicId: string
  settings: Record<string, unknown>
  expectedVersion: number
  actor: ThemeActor
  requestId?: string
}

export type PublishSettingsInput = {
  channelId: number
  themePublicId: string
  expectedVersion: number
  actor: ThemeActor
  requestId?: string
}

/** The settings row is the concurrency unit: the update only writes when `version` matches. */
function versionWhere(channelId: number, themeId: number, expectedVersion: number) {
  return and(
    eq(themeSettings.channelId, channelId),
    eq(themeSettings.themeId, themeId),
    eq(themeSettings.version, expectedVersion),
  )
}

/** Audit guard: an INSERT ... SELECT cannot reference a table that is not in its FROM list. */
function versionExists(channelId: number, themeId: number, expectedVersion: number) {
  return sql`EXISTS (SELECT 1 FROM ${themeSettings}
    WHERE ${themeSettings.channelId} = ${channelId}
      AND ${themeSettings.themeId} = ${themeId}
      AND ${themeSettings.version} = ${expectedVersion})`
}

/**
 * Validates the JSON object (≤ 64 KB) and writes it to `draft`; `settings` (published) is untouched.
 * A stale `expectedVersion` is CONFLICT; the audit row is written only when the draft was written.
 */
export async function saveDraft(
  p: Pick<Platform, "db" | "atomic">,
  input: SaveDraftInput,
  now: number,
): Promise<{ version: number }> {
  const draft = assertSettingsObject(input.settings, "tema ayarları")
  const themeId = await resolveThemeId(p, input.channelId, input.themePublicId)

  const [row] = await p.db
    .select({ version: themeSettings.version })
    .from(themeSettings)
    .where(and(eq(themeSettings.channelId, input.channelId), eq(themeSettings.themeId, themeId)))
    .limit(1)

  if (row && row.version !== input.expectedVersion) {
    throw new ThemeError(
      "CONFLICT",
      `tema ayarları eskidi: ${input.expectedVersion} (güncel ${row.version})`,
    )
  }

  if (!row) {
    if (input.expectedVersion !== 0) {
      throw new ThemeError("CONFLICT", "tema ayarları başkası tarafından değişti")
    }
    const insert = p.db
      .insert(themeSettings)
      .values({
        channelId: input.channelId,
        themeId,
        settings: {},
        draft,
        version: 1,
        updatedAt: now,
      })
      .toSQL()
    const audit = auditStatement(
      p.db,
      {
        actor: input.actor,
        action: "themes:settings.save_draft",
        entityType: "theme_settings",
        entityPublicId: `${input.channelId}:${themeId}`,
        channelId: input.channelId,
        requestId: input.requestId,
        after: { version: 1 },
      },
      now,
    )
    await p.atomic([insert, audit])
    return { version: 1 }
  }

  const where = versionWhere(input.channelId, themeId, input.expectedVersion)
  const update = p.db
    .update(themeSettings)
    .set({ draft, version: sql`${themeSettings.version} + 1`, updatedAt: now })
    .where(where)
    .toSQL()
  const audit = auditStatement(
    p.db,
    {
      actor: input.actor,
      action: "themes:settings.save_draft",
      entityType: "theme_settings",
      entityPublicId: `${input.channelId}:${themeId}`,
      channelId: input.channelId,
      requestId: input.requestId,
      before: { version: input.expectedVersion },
      after: { version: input.expectedVersion + 1 },
    },
    now,
    versionExists(input.channelId, themeId, input.expectedVersion + 1),
  )
  const [rows = 0] = await p.atomic([update, audit])
  if (rows === 0) {
    throw new ThemeError("CONFLICT", "tema ayarları başkası tarafından değişti")
  }
  return { version: input.expectedVersion + 1 }
}

/**
 * Copies `draft` → `settings` (published) and bumps the version; the theme build does not change,
 * so a settings change never needs a rebuild. Stale version is CONFLICT; no draft is INVALID_INPUT.
 */
export async function publishSettings(
  p: Pick<Platform, "db" | "atomic">,
  input: PublishSettingsInput,
  now: number,
): Promise<{ version: number }> {
  const themeId = await resolveThemeId(p, input.channelId, input.themePublicId)
  const [row] = await p.db
    .select({ draft: themeSettings.draft, version: themeSettings.version })
    .from(themeSettings)
    .where(and(eq(themeSettings.channelId, input.channelId), eq(themeSettings.themeId, themeId)))
    .limit(1)
  if (!row) throw new ThemeError("NOT_FOUND", "tema ayarları yok")
  if (row.version !== input.expectedVersion) {
    throw new ThemeError(
      "CONFLICT",
      `tema ayarları eskidi: ${input.expectedVersion} (güncel ${row.version})`,
    )
  }
  if (row.draft === null) throw new ThemeError("INVALID_INPUT", "yayınlanacak taslak yok")

  const where = versionWhere(input.channelId, themeId, input.expectedVersion)
  const update = p.db
    .update(themeSettings)
    .set({ settings: row.draft, version: sql`${themeSettings.version} + 1`, updatedAt: now })
    .where(where)
    .toSQL()
  const audit = auditStatement(
    p.db,
    {
      actor: input.actor,
      action: "themes:settings.publish",
      entityType: "theme_settings",
      entityPublicId: `${input.channelId}:${themeId}`,
      channelId: input.channelId,
      requestId: input.requestId,
      before: { version: input.expectedVersion },
      after: { version: input.expectedVersion + 1 },
    },
    now,
    versionExists(input.channelId, themeId, input.expectedVersion + 1),
  )
  const [rows = 0] = await p.atomic([update, audit])
  if (rows === 0) {
    throw new ThemeError("CONFLICT", "tema ayarları başkası tarafından değişti")
  }
  return { version: input.expectedVersion + 1 }
}
