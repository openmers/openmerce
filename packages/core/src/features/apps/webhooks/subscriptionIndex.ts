import { appInstallations } from "@openmers/db"
import { and, eq, isNull } from "drizzle-orm"
import type { Platform } from "../../../platform"

// In-memory `topic → installations` index (04-genisletme/03 §7). Read on every enqueue; a suspended
// installation is skipped so no new delivery rows are written until an admin resumes it.
// shortcut: no cache yet — the row count is small and a stale cache would miss install/uninstall.

export type WebhookSubscription = {
  installationId: number
  publicId: string
  url: string
}

type Manifest = Record<string, unknown>

/** A webhook entry from a manifest or the private-app form: `{ topic, url }` or `{ events: [...], url }`. */
export function webhookUrlsForTopic(manifest: Manifest, topic: string): string[] {
  const entries = manifest.webhooks
  if (!Array.isArray(entries)) return []
  const urls: string[] = []
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue
    const {
      url,
      topic: single,
      events,
    } = entry as {
      url?: unknown
      topic?: unknown
      events?: unknown
    }
    if (typeof url !== "string") continue
    const topics =
      typeof single === "string"
        ? [single]
        : Array.isArray(events)
          ? events.filter((value): value is string => typeof value === "string")
          : []
    if (topics.includes(topic)) urls.push(url)
  }
  return urls
}

/** Active, non-suspended installations subscribed to `topic`; one entry per installation (the first URL wins). */
export async function subscriptionIndex(
  p: Pick<Platform, "db">,
  topic: string,
): Promise<WebhookSubscription[]> {
  const rows = await p.db
    .select({
      id: appInstallations.id,
      publicId: appInstallations.publicId,
      manifest: appInstallations.manifest,
    })
    .from(appInstallations)
    .where(and(eq(appInstallations.status, "active"), isNull(appInstallations.webhooksSuspendedAt)))
  return rows.flatMap((row) => {
    const url = webhookUrlsForTopic(row.manifest, topic)[0]
    return url ? [{ installationId: row.id, publicId: row.publicId, url }] : []
  })
}
