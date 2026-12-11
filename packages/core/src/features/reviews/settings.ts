import { z } from "zod"
import type { Db, Platform } from "../../platform"
import type { AuditActor } from "../audit"
import { getSettings, registerAppSetting, setSetting } from "../settings"

/** Built-in app id; its tables use the `bia_reviews_` prefix. */
export const REVIEWS_APP_ID = "reviews"
export const REVIEWS_ENABLED_KEY = `${REVIEWS_APP_ID}.enabled`

const flag = z.boolean()

// Disabled by default (09-built-in-apps/04-urun-yorumlari): the store opts in from settings.
registerAppSetting(REVIEWS_APP_ID, "enabled", {
  schema: flag,
  default: false,
  scopes: ["built_in_app"],
})

export type ReviewsSettings = { enabled: boolean }

export async function getReviewsSettings(db: Db): Promise<ReviewsSettings> {
  const rows = await getSettings(db, [{ scope: "built_in_app", scopeId: 0 }])
  const row = rows.find((r) => r.key === REVIEWS_ENABLED_KEY)
  // A missing or stale row falls back to the disabled default.
  return { enabled: flag.safeParse(row?.value).data ?? false }
}

/** Turns the app on or off store-wide; the write is audited by `setSetting`. */
export async function setReviewsEnabled(
  platform: Pick<Platform, "db" | "atomic">,
  enabled: boolean,
  now: number,
  actor: AuditActor,
): Promise<ReviewsSettings> {
  await setSetting(
    platform,
    { scope: "built_in_app", scopeId: 0, key: REVIEWS_ENABLED_KEY, value: enabled },
    now,
    actor,
  )
  return { enabled }
}
