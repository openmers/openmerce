import { z } from "zod"
import type { Db, Platform } from "../../platform"
import type { AuditActor } from "../audit"
import { getSettings, registerAppSetting, setSetting } from "../settings"

/** Built-in app id; its tables use the `bia_back_in_stock_` prefix. */
export const BACK_IN_STOCK_APP_ID = "backInStock"
export const BACK_IN_STOCK_ENABLED_KEY = `${BACK_IN_STOCK_APP_ID}.enabled`

const flag = z.boolean()

// Disabled by default: the store opts in from settings.
registerAppSetting(BACK_IN_STOCK_APP_ID, "enabled", {
  schema: flag,
  default: false,
  scopes: ["built_in_app"],
})

export type BackInStockSettings = { enabled: boolean }

export async function getBackInStockSettings(db: Db): Promise<BackInStockSettings> {
  const rows = await getSettings(db, [{ scope: "built_in_app", scopeId: 0 }])
  const row = rows.find((r) => r.key === BACK_IN_STOCK_ENABLED_KEY)
  // A missing or stale row falls back to the disabled default.
  return { enabled: flag.safeParse(row?.value).data ?? false }
}

/** Turns the app on or off store-wide; the write is audited by `setSetting`. */
export async function setBackInStockEnabled(
  platform: Pick<Platform, "db" | "atomic">,
  enabled: boolean,
  now: number,
  actor: AuditActor,
): Promise<BackInStockSettings> {
  await setSetting(
    platform,
    { scope: "built_in_app", scopeId: 0, key: BACK_IN_STOCK_ENABLED_KEY, value: enabled },
    now,
    actor,
  )
  return { enabled }
}
