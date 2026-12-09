import { customerTags } from "@openmers/db"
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
