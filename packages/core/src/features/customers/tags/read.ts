import { customerChannels, customerTags } from "@openmers/db"
import { sql } from "drizzle-orm"
import { type Platform, sqlStatement } from "../../../platform"

/** All tags of a customer, alphabetical. */
export async function listCustomerTags(
  platform: Pick<Platform, "batch">,
  customerId: number,
): Promise<string[]> {
  const [rows = []] = await platform.batch([
    sqlStatement(sql`SELECT ${customerTags.tag} FROM ${customerTags}
      WHERE ${customerTags.customerId} = ${customerId} ORDER BY ${customerTags.tag}`),
  ])
  return rows.map((row) => String(row.tag))
}

export async function countCustomerTags(
  platform: Pick<Platform, "batch">,
  customerId: number,
): Promise<number> {
  const [rows = []] = await platform.batch([
    sqlStatement(sql`SELECT count(*) AS "count" FROM ${customerTags}
      WHERE ${customerTags.customerId} = ${customerId}`),
  ])
  return Number(rows[0]?.count ?? 0)
}

export async function hasCustomerTag(
  platform: Pick<Platform, "batch">,
  customerId: number,
  tag: string,
): Promise<boolean> {
  const [rows = []] = await platform.batch([
    sqlStatement(sql`SELECT 1 FROM ${customerTags}
      WHERE ${customerTags.customerId} = ${customerId} AND ${customerTags.tag} = ${tag}`),
  ])
  return Boolean(rows[0])
}

export type AdminCustomerTag = { tag: string; customerCount: number }

export const ADMIN_CUSTOMER_TAG_LIMIT = 200

/**
 * Distinct tags across the customers visible in one channel with their customer counts, highest
 * first. Drives from `customer_channels_channel_idx` and joins `customer_tags` by customer, capped
 * at `ADMIN_CUSTOMER_TAG_LIMIT` rows so it never scans tag rows outside the channel.
 */
export async function listAdminCustomerTags(
  platform: Pick<Platform, "batch">,
  channelId: number,
): Promise<AdminCustomerTag[]> {
  const [rows = []] = await platform.batch([
    sqlStatement(sql`SELECT ct."tag" AS "tag", count(*) AS "customer_count"
      FROM ${customerChannels} cc
      JOIN ${customerTags} ct ON ct."customer_id" = cc."customer_id"
      WHERE cc."channel_id" = ${channelId}
      GROUP BY ct."tag"
      ORDER BY "customer_count" DESC, "tag" ASC
      LIMIT ${ADMIN_CUSTOMER_TAG_LIMIT}`),
  ])
  return rows.map((row) => ({
    tag: String(row.tag),
    customerCount: Number(row.customer_count),
  }))
}
