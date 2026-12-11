import { customerChannels, customers } from "@openmers/db"
import { and, eq, sql } from "drizzle-orm"
import { ANONYMOUS_ACTOR, type CtxActor } from "../../../ctx"
import type { Platform } from "../../../platform"
import { auditStatement } from "../../audit"
import { auditActorOf } from "../account/auditActor"
import { CustomerError } from "../types"
import { type CustomerDataExport, exportCustomerData } from "./exportCustomerData"

export type AdminExportCustomerDataInput = {
  customerPublicId: string
  channelId: number
  now: number
  requestId?: string
  actor?: CtxActor
}

/**
 * Admin copy of a customer's personal data. A channel-scoped miss reads as `NOT_FOUND`; every export
 * writes a `customers:export` audit row before the data is returned.
 */
export async function adminExportCustomerData(
  platform: Platform,
  input: AdminExportCustomerDataInput,
): Promise<CustomerDataExport> {
  const db = platform.db
  const [row] = await db
    .select({ id: customers.id })
    .from(customers)
    .where(
      and(
        eq(customers.publicId, input.customerPublicId),
        sql`EXISTS (SELECT 1 FROM ${customerChannels}
          WHERE ${customerChannels.customerId} = ${customers.id}
            AND ${customerChannels.channelId} = ${input.channelId})`,
      ),
    )
    .limit(1)
  if (!row) throw new CustomerError("NOT_FOUND", "customer not found")

  await platform.atomic([
    auditStatement(
      db,
      {
        actor: auditActorOf(input.actor ?? ANONYMOUS_ACTOR),
        action: "customers:export",
        entityType: "customer",
        entityPublicId: input.customerPublicId,
        channelId: input.channelId,
        after: { op: "export" },
        requestId: input.requestId,
      },
      input.now,
    ),
  ])
  const data = await exportCustomerData(platform, {
    customerId: row.id,
    channelId: input.channelId,
    now: input.now,
  })
  if (!data) throw new CustomerError("NOT_FOUND", "customer not found")
  return data
}
