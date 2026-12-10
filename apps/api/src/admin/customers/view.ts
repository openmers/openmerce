import type { AdminCustomerProfile, AdminCustomerSummary } from "@openmers/core"

/** Contract shape; the core keeps `publicId`, the API exposes it as `id`. */
export function customerSummary(row: AdminCustomerSummary) {
  return {
    id: row.publicId,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
    phone: row.phone,
    state: row.state,
    createdAt: row.createdAt,
  }
}

export function customerProfile(row: AdminCustomerProfile) {
  return {
    ...customerSummary(row),
    emailBouncedAt: row.emailBouncedAt,
    groups: row.groups,
    tags: row.tags,
    addressCount: row.addressCount,
    defaultAddressCount: row.defaultAddressCount,
    orderCount: row.orderCount,
    paidTotal: row.paidTotal,
    currency: row.currency,
    lastOrders: row.lastOrders.map((order) => ({
      id: order.publicId,
      number: order.number,
      placedAt: order.placedAt,
      state: order.state,
      totalGross: order.totalGross,
    })),
    deletionRequestedAt: row.deletionRequestedAt,
    legalHold: row.legalHold,
  }
}
