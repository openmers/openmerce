import { appInstallations, PUBLIC_ID_PREFIXES } from "@openmers/db"
import { eq } from "drizzle-orm"
import type { AtomicStatement, Platform } from "../../../platform"
import { auditStatement } from "../../audit"
import { isPermission } from "../../auth"
import { insertWithPublicId } from "../../ids"
import { newAppToken } from "../token"
import { AppError, type AppInstallationRow } from "../types"

export type InstallPrivateAppInput = {
  name: string
  permissions: string[]
  installedByAdminId: number
}

export type InstallPrivateAppResult = {
  app: AppInstallationRow
  /** Returned once; never written in plain form or logged. */
  token: string
}

function assertKnownPermissions(permissions: readonly string[]): void {
  for (const permission of permissions) {
    if (!isPermission(permission)) {
      throw new AppError("UNKNOWN_PERMISSION", `bilinmeyen izin: ${permission}`)
    }
  }
}

/**
 * Installs a manifest-less private app as `active` in one `atomic()`: row + token hash + audit,
 * and returns the plain token exactly once (01-cekirdek-isletme `app_installations`).
 */
export async function installPrivateApp(
  p: Pick<Platform, "db" | "atomic">,
  input: InstallPrivateAppInput,
  now: number,
): Promise<InstallPrivateAppResult> {
  const name = input.name.trim()
  if (name === "") throw new AppError("INVALID_APP", "uygulama adı boş olamaz")
  const permissions = [...new Set(input.permissions)]
  assertKnownPermissions(permissions)

  const appToken = await newAppToken()

  const build = (publicId: string): AtomicStatement[] => {
    const appKey = `private.${publicId}`
    const manifest = {
      id: appKey,
      name,
      permissions,
      webhooks: [],
      syncHooks: [],
      extensions: [],
      agentTools: [],
    }
    const insert = p.db
      .insert(appInstallations)
      .values({
        publicId,
        appKey,
        kind: "private",
        name,
        manifest,
        permissions,
        tokenPrefix: appToken.prefix,
        tokenHash: appToken.hash,
        status: "active",
        installedByAdminId: input.installedByAdminId,
        createdAt: now,
        updatedAt: now,
      })
      .toSQL()
    const audit = auditStatement(
      p.db,
      {
        actor: { type: "admin", id: input.installedByAdminId },
        action: "apps:install",
        entityType: "app_installation",
        entityPublicId: publicId,
        after: { appKey, name, kind: "private", permissions },
      },
      now,
    )
    return [insert, audit]
  }

  const publicId = await insertWithPublicId(p, build, {
    prefix: PUBLIC_ID_PREFIXES.app_installations,
  })
  const [app] = await p.db
    .select()
    .from(appInstallations)
    .where(eq(appInstallations.publicId, publicId))
    .limit(1)
  if (!app) throw new AppError("APP_NOT_FOUND", "kurulum satırı okunamadı")
  return { app, token: appToken.token }
}
