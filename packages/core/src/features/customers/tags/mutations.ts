import { customerChannels, customerTags } from "@openmers/db"
import { type SQL, sql } from "drizzle-orm"
import type { CtxActor } from "../../../ctx"
import { type AtomicStatement, type Platform, sqlStatement } from "../../../platform"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../account/auditActor"
import { loadScopedCustomer } from "../admin/scope"
import { CustomerError } from "../types"
import { CUSTOMER_TAG_LIMIT, normalizeTag } from "./normalize"
import { countCustomerTags, hasCustomerTag } from "./read"

export type CustomerTagCtx = {
  platform: Pick<Platform, "atomic" | "batch" | "db">
  now: number
  actor: CtxActor
  requestId: string
  channelId: number
}

type Scope = { customerPublicId: string }

function audit(
  ctx: CustomerTagCtx,
  action: string,
  customerPublicId: string,
  after: Record<string, unknown>,
  when?: SQL,
): AtomicStatement {
  return auditStatement(
    ctx.platform.db,
    {
      actor: auditActorOf(ctx.actor),
      action,
      entityType: "customer_tag",
      entityPublicId: customerPublicId,
      channelId: ctx.channelId,
      after,
      requestId: ctx.requestId,
    },
    ctx.now,
    when,
  )
}

async function resolveCustomer(
  ctx: CustomerTagCtx,
  customerPublicId: string,
): Promise<{ id: number; state: string }> {
  const customer = await loadScopedCustomer(ctx.platform, {
    customerPublicId,
    channelId: ctx.channelId,
  })
  if (!customer) throw new CustomerError("NOT_FOUND", "customer not found")
  if (customer.state === "anonymized") {
    throw new CustomerError("CONFLICT", "customer is anonymized")
  }
  return customer
}

export type AddCustomerTagInput = Scope & { tag: string }

/** Idempotent add; audits only a real insert. Rejects a 31st tag with `LIMIT_EXCEEDED`. */
export async function addCustomerTag(
  ctx: CustomerTagCtx,
  input: AddCustomerTagInput,
): Promise<{ added: boolean }> {
  const customer = await resolveCustomer(ctx, input.customerPublicId)
  const tag = normalizeTag(input.tag)
  if (await hasCustomerTag(ctx.platform, customer.id, tag)) return { added: false }
  if ((await countCustomerTags(ctx.platform, customer.id)) >= CUSTOMER_TAG_LIMIT) {
    throw new CustomerError(
      "LIMIT_EXCEEDED",
      `a customer may have at most ${CUSTOMER_TAG_LIMIT} tags`,
    )
  }
  await ctx.platform.atomic([
    sqlStatement(sql`INSERT INTO "customer_tags" ("customer_id", "tag") VALUES (${customer.id}, ${tag})
      ON CONFLICT ("customer_id", "tag") DO NOTHING`),
    audit(ctx, "customers:tag.add", input.customerPublicId, { tag }),
  ])
  return { added: true }
}

export type RemoveCustomerTagInput = Scope & { tag: string }

/** Idempotent remove; audits only a real delete. */
export async function removeCustomerTag(
  ctx: CustomerTagCtx,
  input: RemoveCustomerTagInput,
): Promise<{ removed: boolean }> {
  const customer = await resolveCustomer(ctx, input.customerPublicId)
  const tag = normalizeTag(input.tag)
  if (!(await hasCustomerTag(ctx.platform, customer.id, tag))) return { removed: false }
  await ctx.platform.atomic([
    sqlStatement(sql`DELETE FROM "customer_tags"
      WHERE "customer_id" = ${customer.id} AND "tag" = ${tag}`),
    audit(ctx, "customers:tag.remove", input.customerPublicId, { tag }),
  ])
  return { removed: true }
}

export type RenameCustomerTagInput = { from: string; to: string }

/**
 * Channel-scoped rename of one tag; when `to` already exists on a customer it merges (drops the
 * duplicate). Customers already at `CUSTOMER_TAG_LIMIT` that lack `to` are skipped, not split.
 * One atomic batch (`INSERT OR IGNORE` then `DELETE`) and one audit row on a real change.
 */
export async function renameCustomerTag(
  ctx: CustomerTagCtx,
  input: RenameCustomerTagInput,
): Promise<{ changed: number; skipped: number }> {
  const from = normalizeTag(input.from)
  const to = normalizeTag(input.to)
  if (from === to) {
    throw new CustomerError("INVALID_INPUT", "from and to tags must differ")
  }

  const [rows = []] = await ctx.platform.batch([
    sqlStatement(sql`SELECT
      COALESCE(SUM(CASE WHEN EXISTS (
          SELECT 1 FROM ${customerTags} t
          WHERE t."customer_id" = f."customer_id" AND t."tag" = ${to}
        ) OR (SELECT count(*) FROM ${customerTags} n
          WHERE n."customer_id" = f."customer_id") < ${CUSTOMER_TAG_LIMIT}
        THEN 1 ELSE 0 END), 0) AS "changed",
      COALESCE(SUM(CASE WHEN NOT EXISTS (
          SELECT 1 FROM ${customerTags} t
          WHERE t."customer_id" = f."customer_id" AND t."tag" = ${to}
        ) AND (SELECT count(*) FROM ${customerTags} n
          WHERE n."customer_id" = f."customer_id") >= ${CUSTOMER_TAG_LIMIT}
        THEN 1 ELSE 0 END), 0) AS "skipped"
      FROM ${customerTags} f
      WHERE f."tag" = ${from}
        AND EXISTS (SELECT 1 FROM ${customerChannels} cc
          WHERE cc."customer_id" = f."customer_id" AND cc."channel_id" = ${ctx.channelId})`),
  ])
  const changed = Number(rows[0]?.changed ?? 0)
  const skipped = Number(rows[0]?.skipped ?? 0)

  const insert = sql`INSERT OR IGNORE INTO ${customerTags} ("customer_id", "tag")
    SELECT f."customer_id", ${to} FROM ${customerTags} f
    WHERE f."tag" = ${from}
      AND EXISTS (SELECT 1 FROM ${customerChannels} cc
        WHERE cc."customer_id" = f."customer_id" AND cc."channel_id" = ${ctx.channelId})
      AND NOT EXISTS (SELECT 1 FROM ${customerTags} t
        WHERE t."customer_id" = f."customer_id" AND t."tag" = ${to})
      AND (SELECT count(*) FROM ${customerTags} n
        WHERE n."customer_id" = f."customer_id") < ${CUSTOMER_TAG_LIMIT}`
  const remove = sql`DELETE FROM ${customerTags}
    WHERE "tag" = ${from}
      AND "customer_id" IN (
        SELECT f."customer_id" FROM ${customerTags} f
        WHERE f."tag" = ${from}
          AND EXISTS (SELECT 1 FROM ${customerChannels} cc
            WHERE cc."customer_id" = f."customer_id" AND cc."channel_id" = ${ctx.channelId})
          AND EXISTS (SELECT 1 FROM ${customerTags} t
            WHERE t."customer_id" = f."customer_id" AND t."tag" = ${to})
      )`

  await ctx.platform.atomic([
    sqlStatement(insert),
    sqlStatement(remove),
    audit(ctx, "customers:tag.rename", from, { from, to, changed, skipped }, sql`${changed} > 0`),
  ])
  return { changed, skipped }
}
