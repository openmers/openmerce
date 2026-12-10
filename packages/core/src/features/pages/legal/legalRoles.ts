import { pages } from "@openmers/db"
import { and, inArray, isNull } from "drizzle-orm"
import { z } from "zod"
import type { Ctx } from "../../../ctx"
import type { Db } from "../../../platform"
import { isPublicId } from "../../ids"
import { getSettings, registerSetting, resolveSetting, type ScopeRef } from "../../settings"

/**
 * Legal page roles (02-ticaret item 26): a channel maps each role to one page; checkout consents
 * are tied to roles and the order keeps the approved text version. The mapping is a channel
 * setting, so it needs no schema or migration change.
 */
export const LEGAL_PAGE_ROLES = [
  "terms",
  "privacy",
  "returns",
  "shipping",
  "distance-sales",
] as const

export type LegalPageRole = (typeof LEGAL_PAGE_ROLES)[number]

export const LEGAL_PAGES_KEY = "legal.pages"

const pageId = z
  .string()
  .trim()
  .refine((value) => isPublicId(value, "pg"), "invalid page id")

/** Role → page public id. Every role is optional; `null` means "not assigned". */
export const legalPagesSchema = z
  .strictObject({
    terms: pageId.nullable(),
    privacy: pageId.nullable(),
    returns: pageId.nullable(),
    shipping: pageId.nullable(),
    "distance-sales": pageId.nullable(),
  })
  .partial()

export type LegalPagesSetting = z.infer<typeof legalPagesSchema>

/** One role's page version at snapshot time: the page `public_id` and its `version` guard. */
export type LegalPageVersion = { pageId: string; version: number }

/** Roles whose page existed when the snapshot was taken; unassigned or missing pages are absent. */
export type LegalPageVersions = Partial<Record<LegalPageRole, LegalPageVersion>>

// Registered once at import time; an invalid stored value falls back to an empty mapping.
registerSetting(LEGAL_PAGES_KEY, {
  schema: legalPagesSchema,
  default: {},
  scopes: ["global", "channel"],
})

/**
 * Channel → global → empty mapping, through the shared settings mechanism. A stored value that no
 * longer matches the schema is ignored instead of breaking checkout.
 */
export async function resolveLegalPages(
  db: Db,
  channelId: number | null,
): Promise<LegalPagesSetting> {
  const scopes: ScopeRef[] = [{ scope: "global", scopeId: 0 }]
  if (channelId !== null) scopes.push({ scope: "channel", scopeId: channelId })
  const rows = await getSettings(db, scopes)
  const parsed = legalPagesSchema.safeParse(resolveSetting(LEGAL_PAGES_KEY, rows, channelId))
  return parsed.success ? parsed.data : {}
}

export type LegalSnapshotCtx = Pick<Ctx, "platform" | "channel">

/**
 * Role → { pageId, version } for the current channel. Reads the configured mapping, validates it
 * and looks up each referenced page once (one query); a role pointing at a deleted or unknown page
 * is left out. `version` is the page's version counter, which every page write bumps.
 */
export async function legalSnapshot(ctx: LegalSnapshotCtx): Promise<LegalPageVersions> {
  const mapping = await resolveLegalPages(ctx.platform.db, ctx.channel.id)
  const ids = [
    ...new Set(
      LEGAL_PAGE_ROLES.map((role) => mapping[role]).filter(
        (value): value is string => typeof value === "string",
      ),
    ),
  ]
  if (ids.length === 0) return {}

  const rows = await ctx.platform.db
    .select({ publicId: pages.publicId, version: pages.version })
    .from(pages)
    .where(and(inArray(pages.publicId, ids), isNull(pages.deletedAt)))
  const versions = new Map(rows.map((row) => [row.publicId, row.version]))

  const snapshot: LegalPageVersions = {}
  for (const role of LEGAL_PAGE_ROLES) {
    const pageId = mapping[role]
    if (typeof pageId !== "string") continue
    const version = versions.get(pageId)
    if (version === undefined) continue
    snapshot[role] = { pageId, version }
  }
  return snapshot
}
