import {
  addresses,
  carts,
  consents,
  customerChannels,
  customerGroupMembers,
  customerNotes,
  customers,
  customerTags,
  orders,
} from "@openmers/db"
import { sql } from "drizzle-orm"
import { type AtomicStatement, type Platform, sqlStatement } from "../../../platform"
import { ADDRESS_LIMIT } from "../addresses/statements"
import { customerChannelScope } from "../admin/scope"
import { CustomerError } from "../types"

export type MergeCustomerProfile = {
  id: string
  email: string
  firstName: string | null
  lastName: string | null
  state: string
  emailVerified: boolean
}

/** Rows on the source customer a merge would move/point at the target (raw, before dedupe). */
export type MergeRowCounts = {
  orders: number
  carts: number
  addresses: number
  groupMemberships: number
  tags: number
  notes: number
  consents: number
  channelLinks: number
}

export type MergeConflicts = {
  /** Source tags that already exist on the target (they would dedupe). */
  duplicateTags: string[]
  /** Source group memberships already present on the target (they would dedupe). */
  duplicateGroupMemberships: number
  addressesAfterMerge: number
  addressLimitExceeded: boolean
  emailVerifiedDiffers: boolean
  /** Orders of either customer in channels the acting admin cannot see; details are never exposed. */
  hiddenChannelOrders: number
}

export type MergePreview = {
  keep: MergeCustomerProfile
  merge: MergeCustomerProfile
  counts: MergeRowCounts
  conflicts: MergeConflicts
  canMerge: boolean
  blockers: string[]
}

export type MergePreviewInput = {
  keepPublicId: string
  mergePublicId: string
  channelId: number
}

type Row = Record<string, unknown>

type ScopedProfile = { profile: MergeCustomerProfile; mergedInto: number | null }

/** Everything the pure assembly needs, already counted; no I/O below this boundary. */
type MergeFacts = {
  keep: MergeCustomerProfile
  merge: MergeCustomerProfile
  keepTags: string[]
  mergeTags: string[]
  keepGroupIds: number[]
  mergeGroupIds: number[]
  keepAddressCount: number
  mergeAddressCount: number
  moved: Pick<MergeRowCounts, "orders" | "carts" | "notes" | "consents" | "channelLinks">
  hiddenChannelOrders: number
}

export const ADDRESS_LIMIT_BLOCKER = "ADDRESS_LIMIT_EXCEEDED"

/** Pure assembly over pre-counted facts: decides dedupe conflicts and blockers, writes nothing. */
export function assembleMergePreview(facts: MergeFacts): MergePreview {
  const keepTagSet = new Set(facts.keepTags)
  const duplicateTags = [...new Set(facts.mergeTags)].filter((tag) => keepTagSet.has(tag)).sort()
  const keepGroupSet = new Set(facts.keepGroupIds)
  const duplicateGroupMemberships = new Set(
    facts.mergeGroupIds.filter((id) => keepGroupSet.has(id)),
  ).size
  const addressesAfterMerge = facts.keepAddressCount + facts.mergeAddressCount
  const addressLimitExceeded = addressesAfterMerge > ADDRESS_LIMIT
  const blockers = addressLimitExceeded ? [ADDRESS_LIMIT_BLOCKER] : []
  return {
    keep: facts.keep,
    merge: facts.merge,
    counts: {
      ...facts.moved,
      addresses: facts.mergeAddressCount,
      groupMemberships: new Set(facts.mergeGroupIds).size,
      tags: new Set(facts.mergeTags).size,
    },
    conflicts: {
      duplicateTags,
      duplicateGroupMemberships,
      addressesAfterMerge,
      addressLimitExceeded,
      emailVerifiedDiffers: facts.keep.emailVerified !== facts.merge.emailVerified,
      hiddenChannelOrders: facts.hiddenChannelOrders,
    },
    canMerge: blockers.length === 0,
    blockers,
  }
}

function profileQuery(input: { customerPublicId: string; channelId: number }): AtomicStatement {
  return sqlStatement(sql`SELECT ${customers.id} AS "id", ${customers.publicId} AS "public_id",
      ${customers.email} AS "email", ${customers.firstName} AS "first_name",
      ${customers.lastName} AS "last_name", ${customers.state} AS "state",
      ${customers.emailVerifiedAt} AS "email_verified_at", ${customers.mergedInto} AS "merged_into"
    FROM ${customers} WHERE ${customerChannelScope(input)} LIMIT 1`)
}

function toProfile(row: Row | undefined): ScopedProfile | null {
  if (!row) return null
  return {
    profile: {
      id: String(row.public_id),
      email: String(row.email),
      firstName:
        row.first_name === null || row.first_name === undefined ? null : String(row.first_name),
      lastName:
        row.last_name === null || row.last_name === undefined ? null : String(row.last_name),
      state: String(row.state),
      emailVerified: row.email_verified_at !== null && row.email_verified_at !== undefined,
    },
    mergedInto:
      row.merged_into === null || row.merged_into === undefined ? null : Number(row.merged_into),
  }
}

function assertMergeable(scoped: ScopedProfile): void {
  if (scoped.profile.state === "anonymized") {
    throw new CustomerError("CUSTOMER_ANONYMIZED", "cannot merge an anonymized customer")
  }
  if (scoped.mergedInto !== null) {
    throw new CustomerError("CUSTOMER_MERGED", "cannot merge a customer that was already merged")
  }
}

const countOf = (rows: Row[]): number => Number(rows[0]?.n ?? 0)
const tagList = (rows: Row[]): string[] => rows.map((row) => String(row.tag))
const idList = (rows: Row[]): number[] => rows.map((row) => Number(row.group_id))

/**
 * Read-only merge preview (`11-musteriler` §8, roadmap 24.12 slice A). Both customers must be visible
 * through the acting channel (same scope as `getAdminCustomer`), distinct, not anonymized and not already
 * merged. Everything is counted in one batched round trip; nothing is written.
 */
export async function previewMerge(
  platform: Pick<Platform, "batch">,
  input: MergePreviewInput,
): Promise<MergePreview> {
  if (input.keepPublicId === input.mergePublicId) {
    throw new CustomerError("SAME_CUSTOMER", "a customer cannot be merged into itself")
  }
  const [keepRows = [], mergeRows = []] = await platform.batch([
    profileQuery({ customerPublicId: input.keepPublicId, channelId: input.channelId }),
    profileQuery({ customerPublicId: input.mergePublicId, channelId: input.channelId }),
  ])
  const keepScoped = toProfile(keepRows[0])
  const mergeScoped = toProfile(mergeRows[0])
  if (!keepScoped || !mergeScoped) throw new CustomerError("NOT_FOUND", "customer not found")
  if (keepScoped.profile.id === mergeScoped.profile.id) {
    throw new CustomerError("SAME_CUSTOMER", "a customer cannot be merged into itself")
  }
  assertMergeable(keepScoped)
  assertMergeable(mergeScoped)

  const keepId = Number(keepRows[0]?.id)
  const mergeId = Number(mergeRows[0]?.id)
  const [
    keepTagRows = [],
    mergeTagRows = [],
    keepGroupRows = [],
    mergeGroupRows = [],
    keepAddressRows = [],
    mergeAddressRows = [],
    orderCountRows = [],
    cartCountRows = [],
    noteCountRows = [],
    consentCountRows = [],
    channelCountRows = [],
    hiddenOrderRows = [],
  ] = await platform.batch([
    sqlStatement(sql`SELECT ${customerTags.tag} AS "tag" FROM ${customerTags}
      WHERE ${customerTags.customerId} = ${keepId} ORDER BY ${customerTags.tag}`),
    sqlStatement(sql`SELECT ${customerTags.tag} AS "tag" FROM ${customerTags}
      WHERE ${customerTags.customerId} = ${mergeId} ORDER BY ${customerTags.tag}`),
    sqlStatement(sql`SELECT ${customerGroupMembers.groupId} AS "group_id" FROM ${customerGroupMembers}
      WHERE ${customerGroupMembers.customerId} = ${keepId}`),
    sqlStatement(sql`SELECT ${customerGroupMembers.groupId} AS "group_id" FROM ${customerGroupMembers}
      WHERE ${customerGroupMembers.customerId} = ${mergeId}`),
    sqlStatement(sql`SELECT count(*) AS "n" FROM ${addresses}
      WHERE ${addresses.customerId} = ${keepId}`),
    sqlStatement(sql`SELECT count(*) AS "n" FROM ${addresses}
      WHERE ${addresses.customerId} = ${mergeId}`),
    sqlStatement(
      sql`SELECT count(*) AS "n" FROM ${orders} WHERE ${orders.customerId} = ${mergeId}`,
    ),
    sqlStatement(sql`SELECT count(*) AS "n" FROM ${carts} WHERE ${carts.customerId} = ${mergeId}`),
    sqlStatement(sql`SELECT count(*) AS "n" FROM ${customerNotes}
      WHERE ${customerNotes.customerId} = ${mergeId}`),
    sqlStatement(sql`SELECT count(*) AS "n" FROM ${consents}
      WHERE ${consents.customerId} = ${mergeId}`),
    sqlStatement(sql`SELECT count(*) AS "n" FROM ${customerChannels}
      WHERE ${customerChannels.customerId} = ${mergeId}`),
    sqlStatement(sql`SELECT count(*) AS "n" FROM ${orders}
      WHERE ${orders.customerId} IN (${keepId}, ${mergeId})
        AND ${orders.channelId} <> ${input.channelId}`),
  ])

  return assembleMergePreview({
    keep: keepScoped.profile,
    merge: mergeScoped.profile,
    keepTags: tagList(keepTagRows),
    mergeTags: tagList(mergeTagRows),
    keepGroupIds: idList(keepGroupRows),
    mergeGroupIds: idList(mergeGroupRows),
    keepAddressCount: countOf(keepAddressRows),
    mergeAddressCount: countOf(mergeAddressRows),
    moved: {
      orders: countOf(orderCountRows),
      carts: countOf(cartCountRows),
      notes: countOf(noteCountRows),
      consents: countOf(consentCountRows),
      channelLinks: countOf(channelCountRows),
    },
    hiddenChannelOrders: countOf(hiddenOrderRows),
  })
}
