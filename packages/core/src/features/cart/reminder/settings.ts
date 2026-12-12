import { z } from "zod"
import type { Db, Platform } from "../../../platform"
import type { AuditActor } from "../../audit"
import {
  getSettings,
  registerSetting,
  resolveSetting,
  type SettingRow,
  setSetting,
} from "../../settings"

export const CART_REMINDER_ENABLED_KEY = "cart.abandonedReminder.enabled"
export const CART_REMINDER_DELAY_HOURS_KEY = "cart.abandonedReminder.delayHours"

export type CartReminderSettings = { enabled: boolean; delayHours: number }

/** Off by default: a reminder is marketing-adjacent, so the store opts in per channel. */
export const CART_REMINDER_DEFAULTS: CartReminderSettings = { enabled: false, delayHours: 24 }

const enabledSchema = z.boolean()
const delayHoursSchema = z.number().int().min(1).max(168)
const scopes = ["global", "channel"] as const

registerSetting(CART_REMINDER_ENABLED_KEY, {
  schema: enabledSchema,
  default: CART_REMINDER_DEFAULTS.enabled,
  scopes,
})
registerSetting(CART_REMINDER_DELAY_HOURS_KEY, {
  schema: delayHoursSchema,
  default: CART_REMINDER_DEFAULTS.delayHours,
  scopes,
})

export const cartReminderSettingsPatchSchema = z.object({
  enabled: enabledSchema.optional(),
  delayHours: delayHoursSchema.optional(),
})

export type CartReminderSettingsPatch = z.infer<typeof cartReminderSettingsPatchSchema>

/** Channel → global → code default; a stale row falls back to the code default. */
export function readCartReminderSettings(
  rows: readonly SettingRow[],
  channelId: number | null,
): CartReminderSettings {
  const enabled = enabledSchema.safeParse(
    resolveSetting(CART_REMINDER_ENABLED_KEY, rows, channelId),
  )
  const delay = delayHoursSchema.safeParse(
    resolveSetting(CART_REMINDER_DELAY_HOURS_KEY, rows, channelId),
  )
  return {
    enabled: enabled.data ?? CART_REMINDER_DEFAULTS.enabled,
    delayHours: delay.data ?? CART_REMINDER_DEFAULTS.delayHours,
  }
}

export async function resolveCartReminderSettings(
  db: Db,
  channelId: number,
): Promise<CartReminderSettings> {
  const rows = await getSettings(db, [
    { scope: "global", scopeId: 0 },
    { scope: "channel", scopeId: channelId },
  ])
  return readCartReminderSettings(rows, channelId)
}

/** Writes only the provided keys to the channel; each write is audited by `setSetting`. */
export async function updateCartReminderSettings(
  ctx: { platform: Pick<Platform, "db" | "atomic">; channelId: number; now: number },
  patch: CartReminderSettingsPatch,
  actor: AuditActor,
): Promise<CartReminderSettings> {
  const entries: [string, unknown][] = []
  if (patch.enabled !== undefined) entries.push([CART_REMINDER_ENABLED_KEY, patch.enabled])
  if (patch.delayHours !== undefined)
    entries.push([CART_REMINDER_DELAY_HOURS_KEY, patch.delayHours])
  for (const [key, value] of entries) {
    await setSetting(
      ctx.platform,
      { scope: "channel", scopeId: ctx.channelId, key, value },
      ctx.now,
      actor,
    )
  }
  return resolveCartReminderSettings(ctx.platform.db, ctx.channelId)
}
