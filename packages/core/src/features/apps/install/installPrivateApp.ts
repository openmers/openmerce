import { appInstallations, PUBLIC_ID_PREFIXES } from "@openmers/db"
import { eq } from "drizzle-orm"
import type { AtomicStatement, Platform } from "../../../platform"
import { auditStatement } from "../../audit"
import { isPermission } from "../../auth"
import { insertWithPublicId } from "../../ids"
import { setSecret } from "../../secrets"
import { newAppToken } from "../token"
import { AppError, type AppInstallationRow } from "../types"
import { assertPublicHttps } from "../webhooks/assertPublicHttps"
import { newWebhookSecret, webhookSecretRef } from "../webhooks/secret"

export type InstallWebhookInput = { topic: string; url: string }

export type InstallPrivateAppInput = {
  name: string
  permissions: string[]
  installedByAdminId: number
  /** Stored in `manifest.webhooks`; validated with the SSRF syntax check. */
  webhooks?: InstallWebhookInput[]
  /** Dev/test only (`OPENMERS_WEBHOOK_ALLOW_PRIVATE`): permit localhost/private webhook URLs. */
  allowPrivateWebhooks?: boolean
}

export type InstallPrivateAppResult = {
  app: AppInstallationRow
  /** Returned once; never written in plain form or logged. */
  token: string
  /** Returned once; stored only in the vault as `app_installation/<id>/webhook.secret`. */
  webhookSecret: string | null
}

const TOPIC = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/

function assertKnownPermissions(permissions: readonly string[]): void {
  for (const permission of permissions) {
    if (!isPermission(permission)) {
      throw new AppError("UNKNOWN_PERMISSION", `unknown permission: ${permission}`)
    }
  }
}

async function normalizeWebhooks(input: InstallPrivateAppInput): Promise<InstallWebhookInput[]> {
  const seen = new Set<string>()
  const webhooks: InstallWebhookInput[] = []
  for (const entry of input.webhooks ?? []) {
    const topic = entry.topic.trim()
    if (!TOPIC.test(topic)) throw new AppError("INVALID_APP", `invalid webhook topic: ${topic}`)
    const url = (
      await assertPublicHttps(entry.url, { allowPrivate: input.allowPrivateWebhooks })
    ).url.toString()
    const key = `${topic} ${url}`
    if (seen.has(key)) continue
    seen.add(key)
    webhooks.push({ topic, url })
  }
  return webhooks
}

/**
 * Installs a manifest-less private app as `active` in one `atomic()`: row + token hash + audit,
 * then writes the webhook signing secret to the vault and returns both plain values exactly once
 * (01-cekirdek-isletme `app_installations`).
 */
export async function installPrivateApp(
  p: Pick<Platform, "db" | "atomic" | "secrets">,
  input: InstallPrivateAppInput,
  now: number,
): Promise<InstallPrivateAppResult> {
  const name = input.name.trim()
  if (name === "") throw new AppError("INVALID_APP", "app name cannot be empty")
  const permissions = [...new Set(input.permissions)]
  assertKnownPermissions(permissions)
  const webhooks = await normalizeWebhooks(input)

  const appToken = await newAppToken()
  const webhookSecret = newWebhookSecret()

  const build = (publicId: string): AtomicStatement[] => {
    const appKey = `private.${publicId}`
    const manifest = {
      id: appKey,
      name,
      permissions,
      webhooks,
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
        after: { appKey, name, kind: "private", permissions, webhooks: webhooks.length },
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
  if (!app) throw new AppError("APP_NOT_FOUND", "installation row could not be read")

  let storedSecret: string | null = webhookSecret
  try {
    await setSecret(p, webhookSecretRef(app.id), webhookSecret, now, {
      type: "admin",
      id: input.installedByAdminId,
    })
  } catch (error) {
    // A dormant vault (demo mode) may skip the secret only when no webhook needs signing.
    if (webhooks.length > 0) {
      await p.atomic([p.db.delete(appInstallations).where(eq(appInstallations.id, app.id)).toSQL()])
      throw error
    }
    storedSecret = null
  }
  return { app, token: appToken.token, webhookSecret: storedSecret }
}
