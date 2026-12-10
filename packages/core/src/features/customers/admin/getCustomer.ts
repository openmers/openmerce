import {
  addresses,
  customerChannels,
  customerGroupMembers,
  customerGroups,
  customers,
  customerTags,
  orders,
} from "@openmers/db"
import { and, asc, desc, eq, sql } from "drizzle-orm"
import type { Platform } from "../../../platform"

export type AdminCustomerOrder = {
  publicId: string
  number: string
  placedAt: number
  state: string
  totalGross: number
}

export type AdminCustomerProfile = {
  publicId: string
  email: string
  firstName: string | null
  lastName: string | null
  phone: string | null
  state: string
  createdAt: number
  /** Set when the address hard-bounced; delivery skips it until cleared. */
  emailBouncedAt: number | null
  groups: string[]
  tags: string[]
  addressCount: number
  defaultAddressCount: number
  orderCount: number
  /** Paid gross total of the customer's orders in the channel currency. */
  paidTotal: number
  currency: string
  lastOrders: AdminCustomerOrder[]
  deletionRequestedAt: number | null
  legalHold: boolean
}

export type GetAdminCustomerInput = {
  customerPublicId: string
  channelId: number
  /** Active channel currency; only matching paid orders count toward `paidTotal`. */
  currency: string
}

/**
 * One customer visible through the active channel (`customer_channels` link). A customer outside
 * the channel reads as `null`, which the API maps to 404 so existence does not leak.
 */
export async function getAdminCustomer(
  p: Pick<Platform, "db">,
  input: GetAdminCustomerInput,
): Promise<AdminCustomerProfile | null> {
  const channelCondition = sql`EXISTS (SELECT 1 FROM ${customerChannels}
    WHERE ${customerChannels.customerId} = ${customers.id}
      AND ${customerChannels.channelId} = ${input.channelId})`
  const conditions = [eq(customers.publicId, input.customerPublicId), channelCondition]
  const [row] = await p.db
    .select({
      id: customers.id,
      publicId: customers.publicId,
      email: customers.email,
      firstName: customers.firstName,
      lastName: customers.lastName,
      phone: customers.phone,
      state: customers.state,
      createdAt: customers.createdAt,
      emailBouncedAt: customers.emailBouncedAt,
      shippingAddress: customers.defaultShippingAddressId,
      billingAddress: customers.defaultBillingAddressId,
      deletionRequestedAt: customers.deletionRequestedAt,
      legalHold: customers.legalHold,
    })
    .from(customers)
    .where(and(...conditions))
    .limit(1)
  if (!row) return null

  const [groups, tags, addressRows, orderRows, lastOrders] = await Promise.all([
    p.db
      .select({ name: customerGroups.name })
      .from(customerGroupMembers)
      .innerJoin(customerGroups, eq(customerGroups.id, customerGroupMembers.groupId))
      .where(eq(customerGroupMembers.customerId, row.id))
      .orderBy(asc(customerGroups.name)),
    p.db
      .select({ tag: customerTags.tag })
      .from(customerTags)
      .where(eq(customerTags.customerId, row.id))
      .orderBy(asc(customerTags.tag)),
    p.db
      .select({ count: sql<number>`count(*)` })
      .from(addresses)
      .where(eq(addresses.customerId, row.id)),
    p.db
      .select({
        orderCount: sql<number>`count(*)`,
        paidTotal: sql<number>`COALESCE(SUM(CASE WHEN ${orders.paymentStatus} = 'paid'
          AND ${orders.currency} = ${input.currency} THEN ${orders.totalGross} ELSE 0 END), 0)`,
      })
      .from(orders)
      .where(and(eq(orders.customerId, row.id), eq(orders.channelId, input.channelId))),
    p.db
      .select({
        publicId: orders.publicId,
        number: orders.number,
        placedAt: orders.placedAt,
        state: orders.state,
        totalGross: orders.totalGross,
      })
      .from(orders)
      .where(and(eq(orders.customerId, row.id), eq(orders.channelId, input.channelId)))
      .orderBy(desc(orders.placedAt), desc(orders.id))
      .limit(10),
  ])

  const defaults = [row.shippingAddress, row.billingAddress].filter((value) => value !== null)
  return {
    publicId: row.publicId,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
    phone: row.phone,
    state: row.state,
    createdAt: row.createdAt,
    emailBouncedAt: row.emailBouncedAt,
    groups: groups.map((group) => group.name),
    tags: tags.map((tag) => tag.tag),
    addressCount: Number(addressRows[0]?.count ?? 0),
    defaultAddressCount: new Set(defaults).size,
    orderCount: Number(orderRows[0]?.orderCount ?? 0),
    paidTotal: Number(orderRows[0]?.paidTotal ?? 0),
    currency: input.currency,
    lastOrders: lastOrders.map((order) => ({
      publicId: order.publicId,
      number: order.number,
      placedAt: order.placedAt,
      state: order.state,
      totalGross: order.totalGross,
    })),
    deletionRequestedAt: row.deletionRequestedAt,
    legalHold: row.legalHold,
  }
}
