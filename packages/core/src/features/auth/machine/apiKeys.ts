import { adminUsers, apiKeys, channels, PUBLIC_ID_PREFIXES } from "@openmers/db"
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm"
import { auditStatement } from "../../audit"
import { newPublicId } from "../../ids"
import { assertCanGrant } from "../admin/escalation"
import { auditActor, resolveChannel, validPermissions } from "../admin/statements"
import { type AdminAccessCtx, AdminAccessError } from "../admin/types"
import { isPermission } from "../permissions/registry"
import { isMachineKey, issueKey, sha256Hex, verifyKey } from "./machineKey"

/** Characters of the plain key kept for display (`omk_live_ab1`); the rest exists only as a digest. */
export const API_KEY_DISPLAY_PREFIX_LENGTH = 12

export type CreateApiKeyInput = {
  name: string
  permissions: readonly string[]
  /** Channel `public_id`s; omitted or `null` = every channel. */
  channelIds?: readonly string[] | null
  prefix?: "live" | "test"
}

export type CreateApiKeyResult = { publicId: string; key: string; keyPrefix: string }

export type ApiKeyItem = {
  publicId: string
  name: string
  keyPrefix: string
  permissions: string[]
  /** Channel `public_id`s; `null` = every channel. */
  channelIds: string[] | null
  lastUsedAt: number | null
  revokedAt: number | null
  createdAt: number
}

/**
 * Escalation rule shared with role grants: the actor must hold `apiKeys:write` and every permission
 * of the key in each target channel (`null` = everywhere, only through `null`-channel assignments).
 */
function assertCanIssue(
  ctx: AdminAccessCtx,
  permissions: readonly string[],
  channelIds: readonly (number | null)[],
): void {
  for (const channelId of channelIds) {
    assertCanGrant(ctx.actor.assignments, permissions, channelId, "apiKeys:write")
  }
}

/**
 * Issues a machine key. The plain key is returned here once; only its digest and a short display
 * prefix are stored; the key authenticates later through `authenticateApiKey`.
 */
export async function createApiKey(
  ctx: AdminAccessCtx,
  input: CreateApiKeyInput,
  randomBytes: (length: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): Promise<CreateApiKeyResult> {
  const p = ctx.platform
  const name = input.name.trim()
  if (name.length === 0) throw new AdminAccessError("INVALID_INPUT", "name cannot be empty")
  const permissions = validPermissions(input.permissions)
  if (permissions.length === 0) {
    throw new AdminAccessError("INVALID_INPUT", "a key needs at least one permission")
  }
  const channelPublicIds = input.channelIds ? [...new Set(input.channelIds)] : null
  if (channelPublicIds?.length === 0) {
    throw new AdminAccessError("INVALID_INPUT", "channelIds cannot be empty; omit it for all")
  }
  const channelIds = channelPublicIds
    ? await Promise.all(channelPublicIds.map((id) => resolveChannel(p.db, id) as Promise<number>))
    : null
  assertCanIssue(ctx, permissions, channelIds ?? [null])

  const { key, digest } = await issueKey(`omk_${input.prefix ?? "live"}`, randomBytes)
  const keyPrefix = key.slice(0, API_KEY_DISPLAY_PREFIX_LENGTH)
  const publicId = newPublicId(PUBLIC_ID_PREFIXES.api_keys)
  await p.atomic([
    p.db
      .insert(apiKeys)
      .values({
        publicId,
        name,
        keyPrefix,
        keyHash: digest,
        permissions,
        channelIds,
        createdByAdminId: ctx.actor.id,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      })
      .toSQL(),
    auditStatement(
      p.db,
      {
        actor: auditActor(ctx),
        action: "apiKeys:write",
        entityType: "api_key",
        entityPublicId: publicId,
        after: { create: { name, keyPrefix, permissions, channelIds: channelPublicIds } },
        requestId: ctx.requestId,
      },
      ctx.now,
    ),
  ])
  return { publicId, key, keyPrefix }
}

// shortcut: keys are few per store, so the list is not paginated; add a cursor if that changes.
/** Every key, newest first; never the plain key or its digest. */
export async function listApiKeys(
  p: Pick<AdminAccessCtx["platform"], "db">,
): Promise<ApiKeyItem[]> {
  const rows = await p.db
    .select({
      publicId: apiKeys.publicId,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      permissions: apiKeys.permissions,
      channelIds: apiKeys.channelIds,
      lastUsedAt: apiKeys.lastUsedAt,
      revokedAt: apiKeys.revokedAt,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .orderBy(desc(apiKeys.id))
  const ids = [...new Set(rows.flatMap((r) => r.channelIds ?? []))]
  const channelRows =
    ids.length === 0
      ? []
      : await p.db
          .select({ id: channels.id, publicId: channels.publicId })
          .from(channels)
          .where(inArray(channels.id, ids))
  const publicOf = new Map(channelRows.map((c) => [c.id, c.publicId]))
  return rows.map((r) => ({
    ...r,
    channelIds: r.channelIds
      ? r.channelIds.flatMap((id) => {
          const publicId = publicOf.get(id)
          return publicId ? [publicId] : []
        })
      : null,
  }))
}

/**
 * Revokes a key; a second call is a no-op that writes nothing. Taking a key away follows the same
 * escalation rule as issuing it.
 */
export async function revokeApiKey(
  ctx: AdminAccessCtx,
  input: { publicId: string },
): Promise<void> {
  const p = ctx.platform
  const [key] = await p.db
    .select({ id: apiKeys.id, permissions: apiKeys.permissions, channelIds: apiKeys.channelIds })
    .from(apiKeys)
    .where(eq(apiKeys.publicId, input.publicId))
    .limit(1)
  if (!key) throw new AdminAccessError("NOT_FOUND", "api key not found")
  assertCanIssue(
    ctx,
    key.permissions.filter((perm) => isPermission(perm)),
    key.channelIds ?? [null],
  )
  const active = and(eq(apiKeys.id, key.id), isNull(apiKeys.revokedAt))
  const stillActive = sql`EXISTS (SELECT 1 FROM ${apiKeys} WHERE ${active})`
  await p.atomic([
    auditStatement(
      p.db,
      {
        actor: auditActor(ctx),
        action: "apiKeys:write",
        entityType: "api_key",
        entityPublicId: input.publicId,
        after: { revoke: true },
        requestId: ctx.requestId,
      },
      ctx.now,
      stillActive,
    ),
    p.db.update(apiKeys).set({ revokedAt: ctx.now, updatedAt: ctx.now }).where(active).toSQL(),
  ])
}

/** An authenticated machine key: what the admin guard needs to scope the request. */
export type ApiKeyPrincipal = {
  id: number
  publicId: string
  createdByAdminId: number
  permissions: string[]
  /** Internal channel ids; `null` = every channel. */
  channelIds: number[] | null
}

/**
 * The active key matching a presented bearer value, found by its digest; the plain value is never
 * stored or logged. `null` for a malformed, unknown or revoked key, or one whose issuing admin is no
 * longer active (a suspended admin's keys stop with them).
 */
export async function authenticateApiKey(
  p: Pick<AdminAccessCtx["platform"], "db">,
  presented: string,
): Promise<ApiKeyPrincipal | null> {
  if (!isMachineKey(presented)) return null
  const [row] = await p.db
    .select({
      id: apiKeys.id,
      publicId: apiKeys.publicId,
      keyHash: apiKeys.keyHash,
      createdByAdminId: apiKeys.createdByAdminId,
      permissions: apiKeys.permissions,
      channelIds: apiKeys.channelIds,
    })
    .from(apiKeys)
    .innerJoin(adminUsers, eq(adminUsers.id, apiKeys.createdByAdminId))
    .where(
      and(
        eq(apiKeys.keyHash, await sha256Hex(presented)),
        isNull(apiKeys.revokedAt),
        eq(adminUsers.status, "active"),
      ),
    )
    .limit(1)
  if (!row || !(await verifyKey(presented, row.keyHash))) return null
  const { keyHash: _, ...principal } = row
  return principal
}
