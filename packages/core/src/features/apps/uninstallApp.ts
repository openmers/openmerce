import { appInstallations } from "@openmers/db"
import { and, eq, ne, sql } from "drizzle-orm"
import type { Platform } from "../../platform"
import { auditStatement } from "../audit"
import { AppError } from "./types"

export type UninstallAppInput = {
  publicId: string
  adminUserId: number
}

/**
 * Marks the installation `uninstalled` and bumps `version`; the token stops working immediately because
 * `appByToken` only accepts `active`. The row (and its token hash) stays as the audit actor.
 * Returns `false` when there is no active installation with this id.
 */
export async function uninstallApp(
  p: Pick<Platform, "db" | "atomic">,
  input: UninstallAppInput,
  now: number,
): Promise<boolean> {
  const guard = sql`EXISTS (SELECT 1 FROM ${appInstallations}
    WHERE ${appInstallations.publicId} = ${input.publicId}
      AND ${appInstallations.status} <> 'uninstalled')`
  const update = p.db
    .update(appInstallations)
    .set({
      status: "uninstalled",
      uninstalledAt: now,
      updatedAt: now,
      version: sql`${appInstallations.version} + 1`,
    })
    .where(
      and(
        eq(appInstallations.publicId, input.publicId),
        ne(appInstallations.status, "uninstalled"),
      ),
    )
    .toSQL()
  const audit = auditStatement(
    p.db,
    {
      actor: { type: "admin", id: input.adminUserId },
      action: "apps:uninstall",
      entityType: "app_installation",
      entityPublicId: input.publicId,
      before: { status: "active" },
      after: { status: "uninstalled", uninstalledAt: now },
    },
    now,
    guard,
  )
  const [affected = 0] = await p.atomic([update, audit])
  return affected > 0
}

/** Loads an installation that must still be installed; `APP_NOT_FOUND` otherwise. */
export async function requireInstalledApp(p: Pick<Platform, "db">, publicId: string) {
  const [row] = await p.db
    .select()
    .from(appInstallations)
    .where(eq(appInstallations.publicId, publicId))
    .limit(1)
  if (!row || row.status === "uninstalled") {
    throw new AppError("APP_NOT_FOUND", "uygulama kurulu değil")
  }
  return row
}
