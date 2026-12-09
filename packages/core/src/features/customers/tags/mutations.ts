import { sql } from "drizzle-orm"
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
