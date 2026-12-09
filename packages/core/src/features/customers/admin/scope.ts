import { customerChannels, customers } from "@openmers/db"
import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"

/** The channel link that makes a customer visible to the active admin (`getCustomer` scope). */
export function customerChannelScope(input: { customerPublicId: string; channelId: number }) {
  return sql`${customers.publicId} = ${input.customerPublicId} AND EXISTS (SELECT 1 FROM ${customerChannels}
    WHERE ${customerChannels.customerId} = ${customers.id}
      AND ${customerChannels.channelId} = ${input.channelId})`
}

export type ScopedCustomer = { id: number; state: string }

/** Customer row through the channel link; `null` when unknown or outside the channel. */
export async function loadScopedCustomer(
  platform: Pick<Platform, "batch">,
  input: { customerPublicId: string; channelId: number },
): Promise<ScopedCustomer | null> {
  const [rows = []] = await platform.batch([
    sqlStatement(
      sql`SELECT ${customers.id}, ${customers.state} FROM ${customers}
        WHERE ${customerChannelScope(input)}`,
    ),
  ])
  const row = rows[0]
  return row ? { id: Number(row.id), state: String(row.state) } : null
}
