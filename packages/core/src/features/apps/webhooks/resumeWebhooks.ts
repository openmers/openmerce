import { appInstallations } from "@openmers/db"
import { and, eq, isNotNull, ne, sql } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { auditStatement } from "../../audit"

export type ResumeWebhooksInput = {
  publicId: string
  adminUserId: number
}

/**
 * Clears `webhooks_suspended_at` and the failure counter so deliveries start again (`apps:write`).
 * `false` when no suspended, still-installed app has this id.
 */
export async function resumeWebhooks(
  p: Pick<Platform, "db" | "atomic">,
  input: ResumeWebhooksInput,
  now: number,
): Promise<boolean> {
  const update = p.db
    .update(appInstallations)
    .set({
      webhooksSuspendedAt: null,
      consecutiveFailures: 0,
      updatedAt: now,
      version: sql`${appInstallations.version} + 1`,
    })
    .where(
      and(
        eq(appInstallations.publicId, input.publicId),
        ne(appInstallations.status, "uninstalled"),
        isNotNull(appInstallations.webhooksSuspendedAt),
      ),
    )
    .toSQL()
  // Guard reads the updated row: only this write leaves the cleared state with `updated_at = now`.
  const guard = sql`EXISTS (SELECT 1 FROM ${appInstallations}
    WHERE ${appInstallations.publicId} = ${input.publicId}
      AND ${appInstallations.webhooksSuspendedAt} IS NULL
      AND ${appInstallations.updatedAt} = ${now})`
  const audit = auditStatement(
    p.db,
    {
      actor: { type: "admin", id: input.adminUserId },
      action: "apps:webhooks_resumed",
      entityType: "app_installation",
      entityPublicId: input.publicId,
      after: { webhooksSuspendedAt: null, consecutiveFailures: 0 },
    },
    now,
    guard,
  )
  const [affected = 0] = await p.atomic([update, audit])
  return affected > 0
}
