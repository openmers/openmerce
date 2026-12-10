import { z } from "zod"
import type { Db, Platform } from "../../../platform"
import {
  getSettings,
  registerSetting,
  resolveSetting,
  type ScopeRef,
  setSetting,
} from "../../settings"

/** Opt-in: cart line taxes come from the registered external tax port (off by default). */
export const TAX_EXTERNAL_ENABLED_KEY = "tax.externalEnabled"

const flagSchema = z.boolean()

registerSetting(TAX_EXTERNAL_ENABLED_KEY, {
  schema: flagSchema,
  default: false,
  scopes: ["global", "channel"],
})

/** Channel → global → default; a stale or invalid row reads as off. */
export async function externalTaxEnabled(db: Db, channelId: number): Promise<boolean> {
  const refs: ScopeRef[] = [
    { scope: "global", scopeId: 0 },
    { scope: "channel", scopeId: channelId },
  ]
  const rows = await getSettings(db, refs)
  return (
    flagSchema.safeParse(resolveSetting(TAX_EXTERNAL_ENABLED_KEY, rows, channelId)).data === true
  )
}

export type ExternalTaxSettingCtx = {
  platform: Pick<Platform, "db" | "atomic">
  channelId: number
  now: number
  actor: Parameters<typeof setSetting>[3]
}

/** Writes the channel's opt-in flag (audited like other settings) and reads it back. */
export async function setExternalTaxEnabled(
  ctx: ExternalTaxSettingCtx,
  enabled: boolean,
): Promise<boolean> {
  await setSetting(
    ctx.platform,
    {
      scope: "channel",
      scopeId: ctx.channelId,
      key: TAX_EXTERNAL_ENABLED_KEY,
      value: enabled,
    },
    ctx.now,
    ctx.actor,
  )
  return externalTaxEnabled(ctx.platform.db, ctx.channelId)
}
