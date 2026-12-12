import { channels } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import type { AtomicStatement, Platform } from "../../../platform"
import { assertChannelLists } from "./insertChannel"

/** Changeable fields; id, default flag and counter are excluded. */
export type ChannelPatch = Partial<
  Omit<
    typeof channels.$inferInsert,
    "id" | "publicId" | "isDefault" | "settingsVersion" | "createdAt" | "updatedAt"
  >
>

/**
 * Updates fields; `settings_version + 1` and `updated_at` in the same statement. Affected rows (0 = none,
 * or `expectedVersion` given and no longer current). Lists are validated when the patch carries all four.
 */
export async function updateChannel(
  p: Pick<Platform, "db" | "atomic">,
  id: number,
  patch: ChannelPatch,
  now: number,
  expectedVersion?: number,
  extraStatements: readonly AtomicStatement[] = [],
): Promise<number> {
  const { defaultCurrency, currencies, defaultLang, langs } = patch
  if (defaultCurrency && currencies && defaultLang && langs) {
    assertChannelLists({ defaultCurrency, currencies, defaultLang, langs })
  }
  const stmt = p.db
    .update(channels)
    .set({ ...patch, settingsVersion: sql`${channels.settingsVersion} + 1`, updatedAt: now })
    .where(
      and(
        eq(channels.id, id),
        expectedVersion === undefined ? undefined : eq(channels.settingsVersion, expectedVersion),
      ),
    )
    .toSQL()
  // Extra statements (e.g. the setup tax preset, an audit row) share the same transaction.
  const results = await p.atomic([...extraStatements, stmt])
  return results.at(-1) ?? 0
}
