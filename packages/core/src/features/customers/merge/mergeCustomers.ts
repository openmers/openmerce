import { customers } from "@openmers/db"
import { sql } from "drizzle-orm"
import { ANONYMOUS_ACTOR, type CtxActor } from "../../../ctx"
import type { Platform } from "../../../platform"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../account/auditActor"
import { CustomerError } from "../types"
import {
  dedupeStatements,
  mergeGuard,
  profileStatements,
  repointStatements,
} from "./mergeStatements"
import { inspectMerge } from "./previewMerge"
import type { MergePreviewInput, MergeRowCounts } from "./types"

export type MergeCustomersInput = MergePreviewInput & {
  /** Request clock; defaults to `Date.now()` when called outside a request context. */
  now?: number
  requestId?: string
  actor?: CtxActor
}

/**
 * Irreversible customer merge (`11-musteriler` §8, roadmap 24.12). The preview's validation runs first
 * (channel scope, anonymized/merged/same-customer errors); any blocker refuses with `LIMIT_EXCEEDED`. Then one
 * guarded `atomic()` batch moves everything to the keeper and marks the source `merged_into` + `disabled`.
 * The source row is never deleted (historic orders, legal retention); its stored payment methods stay on it,
 * since provider tokens are bound to the provider-side profile they were created for. No customer stats read
 * model is written anywhere yet, so there is nothing to recompute.
 */
export async function mergeCustomers(
  platform: Pick<Platform, "db" | "batch" | "atomic">,
  input: MergeCustomersInput,
): Promise<{ counts: MergeRowCounts }> {
  const now = input.now ?? Date.now()
  const db = platform.db
  const { preview, ...ids } = await inspectMerge(platform, input)
  if (!preview.canMerge) {
    throw new CustomerError("LIMIT_EXCEEDED", preview.blockers.join(", "))
  }

  const ok = mergeGuard(ids)
  const profile = profileStatements(db, ids, ok, now)
  const repoint = repointStatements(db, ids, ok)
  const dedupe = dedupeStatements(db, ids, ok)
  const markIndex = repoint.length + dedupe.length + profile.markIndex
  // Audit only when this batch marked the source (the version moved exactly one step past the preview).
  const marked = sql`EXISTS (SELECT 1 FROM ${customers} WHERE ${customers.id} = ${ids.mergeId}
    AND ${customers.mergedInto} = ${ids.keepId} AND ${customers.version} = ${ids.mergeVersion + 1})`

  const result = await platform.atomic([
    ...repoint,
    ...dedupe,
    ...profile.stmts,
    auditStatement(
      db,
      {
        actor: auditActorOf(input.actor ?? ANONYMOUS_ACTOR),
        action: "customers:merge",
        entityType: "customer",
        entityPublicId: input.keepPublicId,
        channelId: input.channelId,
        after: { mergedFrom: input.mergePublicId, moved: preview.counts },
        requestId: input.requestId,
      },
      now,
      marked,
    ),
  ])

  if ((result[markIndex] ?? 0) === 0) {
    // Lost a race: re-validate for the precise error, otherwise report a generic conflict.
    const again = await inspectMerge(platform, input)
    if (!again.preview.canMerge) {
      throw new CustomerError("LIMIT_EXCEEDED", again.preview.blockers.join(", "))
    }
    throw new CustomerError("CONFLICT", "customers changed during the merge; retry")
  }
  return { counts: preview.counts }
}
