import {
  addresses,
  collectionVariants,
  customerChannels,
  customerGroupMembers,
  customers,
  orders,
  type policyResources,
  productChannels,
  products,
  productVariants,
} from "@openmers/db"
import { type Column, type SQL, sql, type Table } from "drizzle-orm"

// 06-guvenlik-ve-yetki.md "Kayıt düzeyi erişim politikaları": a policy condition may only bind to
// indexed scope columns, so every field here is either a column on the resource table or an
// EXISTS over an indexed link table. Field names are the document's snake_case names; the column
// behind them is the schema's (e.g. `assigned_to` → `assigned_admin_id`).
//
// Not mapped yet, deliberately:
// - `companies` and `quotes`: their tables land in 0023, so a policy for them is rejected instead of
//   being silently ignored.
// - `orders.shipping_country` / `shipping_province`: the schema keeps a single `shipping_region`
//   copy, indexed by `orders_region_idx`; splitting it is a schema decision.
// - `products.product_type` / flagged custom field: neither is indexed in the schema.

export type PolicyResource = (typeof policyResources)[number]

/** A scope field: a direct column, or a membership predicate over an indexed link table. */
export type ScopeField =
  | { kind: "column"; column: Column }
  | {
      kind: "membership"
      /** `EXISTS (...)` with the value bound as a parameter. */
      match: (value: unknown) => SQL
      /** `EXISTS (...)` without a value condition (for `is_null` / `is_not_null`). */
      any: SQL
    }

export type ResourceScope = {
  table: Table
  fields: Readonly<Record<string, ScopeField>>
}

/** `customers.channel`: link-table membership (index `customer_channels_channel_idx`). */
const customerChannel: ScopeField = {
  kind: "membership",
  match: (value) => sql`EXISTS (SELECT 1 FROM ${customerChannels}
    WHERE ${customerChannels.customerId} = ${customers.id}
      AND ${customerChannels.channelId} = ${value})`,
  any: sql`EXISTS (SELECT 1 FROM ${customerChannels}
    WHERE ${customerChannels.customerId} = ${customers.id})`,
}

/** `customers.group_id`: membership in `customer_group_members` (PK on group first). */
const customerGroup: ScopeField = {
  kind: "membership",
  match: (value) => sql`EXISTS (SELECT 1 FROM ${customerGroupMembers}
    WHERE ${customerGroupMembers.customerId} = ${customers.id}
      AND ${customerGroupMembers.groupId} = ${value})`,
  any: sql`EXISTS (SELECT 1 FROM ${customerGroupMembers}
    WHERE ${customerGroupMembers.customerId} = ${customers.id})`,
}

/** `customers.country`: country of the default shipping address (PK lookup, then `country`). */
const customerCountry: ScopeField = {
  kind: "membership",
  match: (value) => sql`EXISTS (SELECT 1 FROM ${addresses}
    WHERE ${addresses.id} = ${customers.defaultShippingAddressId}
      AND ${addresses.country} = ${value})`,
  any: sql`EXISTS (SELECT 1 FROM ${addresses}
    WHERE ${addresses.id} = ${customers.defaultShippingAddressId})`,
}

/** `products.channel`: link-table membership (index `product_channels_channel_idx`). */
const productChannel: ScopeField = {
  kind: "membership",
  match: (value) => sql`EXISTS (SELECT 1 FROM ${productChannels}
    WHERE ${productChannels.productId} = ${products.id}
      AND ${productChannels.channelId} = ${value})`,
  any: sql`EXISTS (SELECT 1 FROM ${productChannels}
    WHERE ${productChannels.productId} = ${products.id})`,
}

/** `products.collection_id`: the product has a variant in the collection (PK prefix on collection). */
const productCollection: ScopeField = {
  kind: "membership",
  match: (value) => sql`EXISTS (SELECT 1 FROM ${collectionVariants} cv
    JOIN ${productVariants} pv ON pv.id = ${collectionVariants.variantId}
    WHERE pv.product_id = ${products.id} AND cv.collection_id = ${value})`,
  any: sql`EXISTS (SELECT 1 FROM ${collectionVariants} cv
    JOIN ${productVariants} pv ON pv.id = ${collectionVariants.variantId}
    WHERE pv.product_id = ${products.id})`,
}

/** Resource → table + bindable scope fields. Resources absent here cannot be scoped yet. */
export const SCOPE_FIELDS: Readonly<Partial<Record<PolicyResource, ResourceScope>>> = {
  orders: {
    table: orders,
    fields: {
      channel_id: { kind: "column", column: orders.channelId },
      company_id: { kind: "column", column: orders.companyId },
      shipping_region: { kind: "column", column: orders.shippingRegion },
      assigned_to: { kind: "column", column: orders.assignedAdminId },
    },
  },
  customers: {
    table: customers,
    fields: {
      channel: customerChannel,
      group_id: customerGroup,
      country: customerCountry,
      assigned_to: { kind: "column", column: customers.assignedAdminId },
    },
  },
  products: {
    table: products,
    fields: {
      channel: productChannel,
      collection_id: productCollection,
    },
  },
}
