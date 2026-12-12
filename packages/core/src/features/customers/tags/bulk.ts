import { customerChannels, customers, customerTags } from "@openmers/db"
import { sql } from "drizzle-orm"
import { chunked, inChunks, sqlStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../account/auditActor"
import { CustomerError } from "../types"
import type { CustomerTagCtx } from "./mutations"
import { CUSTOMER_TAG_LIMIT, normalizeTag } from "./normalize"

export const BULK_TAG_MAX_CUSTOMERS = 500

export type BulkTagCustomersInput = {
  tag: string
  action: "add" | "remove"
  customerIds: string[]
}

/**
 * `changed`: tag really added/removed; `unchanged`: already in the requested state; `missing`:
 * unknown or outside the admin's channel (single-tag `NOT_FOUND`); `skipped`: anonymized
 * (single-tag `CONFLICT`) or, on add, already at `CUSTOMER_TAG_LIMIT` (single-tag `LIMIT_EXCEEDED`).
 */
export type BulkTagCustomersResult = {
  changed: number
  unchanged: number
  missing: number
  skipped: number
}

type Row = { id: number; state: string; has: boolean; count: number }

/** Adds or removes one tag on up to 500 customers in one atomic batch with one audit row. */
export async function bulkTagCustomers(
  ctx: CustomerTagCtx,
  input: BulkTagCustomersInput,
): Promise<BulkTagCustomersResult> {
  const tag = normalizeTag(input.tag)
  const ids = [...new Set(input.customerIds)]
  if (ids.length < 1 || ids.length > BULK_TAG_MAX_CUSTOMERS) {
    throw new CustomerError(
      "INVALID_INPUT",
      `customerIds must hold 1..${BULK_TAG_MAX_CUSTOMERS} customers`,
    )
  }

  const rows = await inChunks(
    ids,
    async (chunk) => {
      const [found = []] = await ctx.platform.batch([
        sqlStatement(sql`SELECT c."id", c."state",
          EXISTS (SELECT 1 FROM ${customerTags} t WHERE t."customer_id" = c."id" AND t."tag" = ${tag}) AS "has",
          (SELECT count(*) FROM ${customerTags} n WHERE n."customer_id" = c."id") AS "count"
          FROM ${customers} c
          WHERE c."public_id" IN (${sql.join(
            chunk.map((id) => sql`${id}`),
            sql`, `,
          )})
            AND EXISTS (SELECT 1 FROM ${customerChannels} cc
              WHERE cc."customer_id" = c."id" AND cc."channel_id" = ${ctx.channelId})`),
      ])
      return found.map(
        (r): Row => ({
          id: Number(r.id),
          state: String(r.state),
          has: Boolean(Number(r.has)),
          count: Number(r.count),
        }),
      )
    },
    { parallel: true },
  )

  const add = input.action === "add"
  const targets: number[] = []
  let unchanged = 0
  let skipped = 0
  for (const row of rows) {
    if (row.state === "anonymized") skipped++
    else if (row.has === add) unchanged++
    else if (add && row.count >= CUSTOMER_TAG_LIMIT) skipped++
    else targets.push(row.id)
  }
  const result = {
    changed: targets.length,
    unchanged,
    missing: ids.length - rows.length,
    skipped,
  }
  if (targets.length === 0) return result

  const writes = chunked(targets).map((chunk) => {
    const list = sql.join(
      chunk.map((id) => sql`${id}`),
      sql`, `,
    )
    // The limit guard repeats in SQL so a concurrent add cannot push a customer past it.
    return sqlStatement(
      add
        ? sql`INSERT OR IGNORE INTO ${customerTags} ("customer_id", "tag")
            SELECT c."id", ${tag} FROM ${customers} c WHERE c."id" IN (${list})
              AND (SELECT count(*) FROM ${customerTags} n WHERE n."customer_id" = c."id") < ${CUSTOMER_TAG_LIMIT}`
        : sql`DELETE FROM ${customerTags} WHERE "tag" = ${tag} AND "customer_id" IN (${list})`,
    )
  })
  await ctx.platform.atomic([
    ...writes,
    auditStatement(
      ctx.platform.db,
      {
        actor: auditActorOf(ctx.actor),
        action: add ? "customers:tag.bulk_add" : "customers:tag.bulk_remove",
        entityType: "customer_tag",
        entityPublicId: tag,
        channelId: ctx.channelId,
        after: { tag, ...result },
        requestId: ctx.requestId,
      },
      ctx.now,
    ),
  ])
  return result
}
