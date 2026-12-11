import { z } from "zod"
import type { Db, Platform } from "../../platform"
import type { AuditActor } from "../audit"
import { getSettings, registerAppSetting, setSetting } from "../settings"

/** Built-in app id; its tables use the `bia_wishlist_` prefix. */
export const WISHLIST_APP_ID = "wishlist"
export const WISHLIST_ENABLED_KEY = `${WISHLIST_APP_ID}.enabled`

const flag = z.boolean()

// Disabled by default (09-built-in-apps/03-favori-listesi): the store opts in from settings.
registerAppSetting(WISHLIST_APP_ID, "enabled", {
  schema: flag,
  default: false,
  scopes: ["built_in_app"],
})

export type WishlistSettings = { enabled: boolean }

export async function getWishlistSettings(db: Db): Promise<WishlistSettings> {
  const rows = await getSettings(db, [{ scope: "built_in_app", scopeId: 0 }])
  const row = rows.find((r) => r.key === WISHLIST_ENABLED_KEY)
  // A missing or stale row falls back to the disabled default.
  return { enabled: flag.safeParse(row?.value).data ?? false }
}

/** Turns the app on or off store-wide; the write is audited by `setSetting`. */
export async function setWishlistEnabled(
  platform: Pick<Platform, "db" | "atomic">,
  enabled: boolean,
  now: number,
  actor: AuditActor,
): Promise<WishlistSettings> {
  await setSetting(
    platform,
    { scope: "built_in_app", scopeId: 0, key: WISHLIST_ENABLED_KEY, value: enabled },
    now,
    actor,
  )
  return { enabled }
}
