import { channelDomains, channels } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { type AuditEntry, auditStatement } from "../../audit"
import { normalizeHost } from "../resolveChannel"

/**
 * Removes one domain of a channel. Returns the deleted rows (0/1). The SQL keeps the last domain of the
 * default channel even if the caller's in-memory copy is stale (the store would become unreachable).
 */
export async function removeChannelDomain(
  p: Pick<Platform, "db" | "atomic">,
  channelId: number,
  domain: string,
  audit?: { entry: AuditEntry; now: number },
): Promise<number> {
  const name = normalizeHost(domain)
  const keepsDefaultReachable = sql`(NOT EXISTS (SELECT 1 FROM ${channels} WHERE ${channels.id} = ${channelId} AND ${channels.isDefault} = 1)
    OR (SELECT count(*) FROM ${channelDomains} AS d WHERE d.channel_id = ${channelId}) > 1)`
  // The audit row runs first, under the delete's own condition, so it exists only if the delete does.
  const exists = sql`EXISTS (SELECT 1 FROM ${channelDomains} AS d WHERE d.channel_id = ${channelId} AND d.domain = ${name})`
  const results = await p.atomic([
    ...(audit
      ? [auditStatement(p.db, audit.entry, audit.now, sql`${exists} AND ${keepsDefaultReachable}`)]
      : []),
    p.db
      .delete(channelDomains)
      .where(
        and(
          eq(channelDomains.channelId, channelId),
          eq(channelDomains.domain, name),
          keepsDefaultReachable,
        ),
      )
      .toSQL(),
  ])
  return results.at(-1) ?? 0
}

/**
 * Makes `domain` the channel's primary; the old primary becomes a `serve` secondary in the same
 * `atomic()` (demote first: one primary per channel is a unique index). Returns 0 if the domain is
 * not on this channel, and then nothing is changed.
 */
export async function setPrimaryChannelDomain(
  p: Pick<Platform, "db" | "atomic">,
  channelId: number,
  domain: string,
  now: number,
  audit?: AuditEntry,
): Promise<number> {
  const name = normalizeHost(domain)
  const target = sql`EXISTS (SELECT 1 FROM ${channelDomains} AS d WHERE d.channel_id = ${channelId} AND d.domain = ${name})`
  // Audited only when the domain exists and is not already the primary (otherwise nothing changes).
  const promotes = sql`EXISTS (SELECT 1 FROM ${channelDomains} AS d WHERE d.channel_id = ${channelId} AND d.domain = ${name} AND d.is_primary = 0)`
  const results = await p.atomic([
    ...(audit ? [auditStatement(p.db, audit, now, promotes)] : []),
    p.db
      .update(channelDomains)
      .set({ isPrimary: false, secondaryMode: "serve", updatedAt: now })
      .where(
        and(eq(channelDomains.channelId, channelId), eq(channelDomains.isPrimary, true), target),
      )
      .toSQL(),
    p.db
      .update(channelDomains)
      .set({ isPrimary: true, secondaryMode: null, updatedAt: now })
      .where(and(eq(channelDomains.channelId, channelId), eq(channelDomains.domain, name)))
      .toSQL(),
  ])
  return results.at(-1) ?? 0
}
