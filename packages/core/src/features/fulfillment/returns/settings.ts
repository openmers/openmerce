import { z } from "zod"
import type { Db } from "../../../platform"
import { auditActorOf } from "../../customers/account/auditActor"
import {
  getSettings,
  registerSetting,
  resolveSetting,
  type ScopeRef,
  type SettingRow,
  setSetting,
} from "../../settings"
import type { ReturnCtx } from "./types"

/** Per-channel return settings (10-kargo §3); values fall back to these documented defaults. */
export type ReturnSettings = {
  /** Store return window in days, counted from delivery. */
  maxDays: number
  /** Customer-facing return policy text. */
  description: string
  /** Whether a shop customer may open a return. */
  customerCanRequest: boolean
  /** Skip `requested` and approve the return immediately. */
  autoApprove: boolean
}

export const RETURN_SETTINGS_DEFAULTS: ReturnSettings = {
  maxDays: 14,
  description: "",
  customerCanRequest: true,
  autoApprove: false,
}

export const RETURN_MAX_DAYS_KEY = "returns.maxDays"
export const RETURN_DESCRIPTION_KEY = "returns.description"
export const RETURN_CUSTOMER_CAN_REQUEST_KEY = "returns.customerCanRequest"
export const RETURN_AUTO_APPROVE_KEY = "returns.autoApprove"

const maxDaysSchema = z.number().int().min(1).max(365)
const descriptionSchema = z.string().max(4000)
const flagSchema = z.boolean()
const scopes = ["global", "channel"] as const

registerSetting(RETURN_MAX_DAYS_KEY, {
  schema: maxDaysSchema,
  default: RETURN_SETTINGS_DEFAULTS.maxDays,
  scopes,
})
registerSetting(RETURN_DESCRIPTION_KEY, {
  schema: descriptionSchema,
  default: RETURN_SETTINGS_DEFAULTS.description,
  scopes,
})
registerSetting(RETURN_CUSTOMER_CAN_REQUEST_KEY, {
  schema: flagSchema,
  default: RETURN_SETTINGS_DEFAULTS.customerCanRequest,
  scopes,
})
registerSetting(RETURN_AUTO_APPROVE_KEY, {
  schema: flagSchema,
  default: RETURN_SETTINGS_DEFAULTS.autoApprove,
  scopes,
})

export const returnSettingsPatchSchema = z.object({
  maxDays: maxDaysSchema.optional(),
  description: descriptionSchema.optional(),
  customerCanRequest: flagSchema.optional(),
  autoApprove: flagSchema.optional(),
})

export type ReturnSettingsPatch = z.infer<typeof returnSettingsPatchSchema>

export type LoadedReturnSettings = {
  settings: ReturnSettings
  /** Whether a store actually wrote `returns.maxDays`; unset keeps the old `other` window. */
  maxDaysConfigured: boolean
}

function readSetting<T>(
  key: string,
  schema: z.ZodType<T>,
  fallback: T,
  rows: readonly SettingRow[],
  channelId: number | null,
): T {
  const parsed = schema.safeParse(resolveSetting(key, rows, channelId))
  return parsed.success ? parsed.data : fallback
}

function isConfigured(key: string, rows: readonly SettingRow[], channelId: number | null): boolean {
  return rows.some(
    (row) =>
      row.key === key &&
      (row.scope === "global" ||
        (channelId !== null && row.scope === "channel" && row.scopeId === channelId)),
  )
}

/** Channel → global → code default, validated per key so a stale row falls back safely. */
export async function loadReturnSettings(
  db: Db,
  channelId: number | null,
): Promise<LoadedReturnSettings> {
  const refs: ScopeRef[] = [{ scope: "global", scopeId: 0 }]
  if (channelId !== null) refs.push({ scope: "channel", scopeId: channelId })
  const rows = await getSettings(db, refs)
  return {
    settings: {
      maxDays: readSetting(
        RETURN_MAX_DAYS_KEY,
        maxDaysSchema,
        RETURN_SETTINGS_DEFAULTS.maxDays,
        rows,
        channelId,
      ),
      description: readSetting(
        RETURN_DESCRIPTION_KEY,
        descriptionSchema,
        RETURN_SETTINGS_DEFAULTS.description,
        rows,
        channelId,
      ),
      customerCanRequest: readSetting(
        RETURN_CUSTOMER_CAN_REQUEST_KEY,
        flagSchema,
        RETURN_SETTINGS_DEFAULTS.customerCanRequest,
        rows,
        channelId,
      ),
      autoApprove: readSetting(
        RETURN_AUTO_APPROVE_KEY,
        flagSchema,
        RETURN_SETTINGS_DEFAULTS.autoApprove,
        rows,
        channelId,
      ),
    },
    maxDaysConfigured: isConfigured(RETURN_MAX_DAYS_KEY, rows, channelId),
  }
}

export async function resolveReturnSettings(
  db: Db,
  channelId: number | null,
): Promise<ReturnSettings> {
  return (await loadReturnSettings(db, channelId)).settings
}

/** Writes only the keys present in `patch` to the request channel; each write is audited. */
export async function updateReturnSettings(
  ctx: Pick<ReturnCtx, "platform" | "channelId" | "now" | "actor">,
  patch: ReturnSettingsPatch,
): Promise<ReturnSettings> {
  const actor = auditActorOf(ctx.actor)
  const entries: [string, unknown][] = []
  if (patch.maxDays !== undefined) entries.push([RETURN_MAX_DAYS_KEY, patch.maxDays])
  if (patch.description !== undefined) entries.push([RETURN_DESCRIPTION_KEY, patch.description])
  if (patch.customerCanRequest !== undefined) {
    entries.push([RETURN_CUSTOMER_CAN_REQUEST_KEY, patch.customerCanRequest])
  }
  if (patch.autoApprove !== undefined) entries.push([RETURN_AUTO_APPROVE_KEY, patch.autoApprove])
  for (const [key, value] of entries) {
    await setSetting(
      ctx.platform,
      { scope: "channel", scopeId: ctx.channelId, key, value },
      ctx.now,
      actor,
    )
  }
  return resolveReturnSettings(ctx.platform.db, ctx.channelId)
}
