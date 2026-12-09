import {
  addresses,
  customerConsentState,
  customerGroupMembers,
  customerGroups,
  customers,
  customerTags,
  orders,
} from "@openmers/db"
import { type SQL, sql } from "drizzle-orm"
import type { Cond, LeafCondition, Rule, RuleGroup } from "./ruleSchema"

// Smart-group compiler: one bound-parameter SQL condition over the `customers` table.
//
// Read-model note: `customer_stats`/`customer_spend` do not exist in this schema, so every aggregate
// is a correlated subquery on `orders` scoped to the given channel. "Paid" matches the reports
// module (admin/topCustomers.ts): state <> 'cancelled' AND payment_status IN
// ('paid', 'partially_refunded'). `total_paid` sums `total_gross` of those orders and does not
// subtract refunds (reports book refunds separately). Money values are integer minor units,
// matching `orders.total_gross`.

export const DAY_MS = 86_400_000

export type CompileRuleOptions = { now: number; channelId: number }

/** Compiles a validated rule into a single SQL condition; use it in a `where` over `customers`. */
export function compileRule(rule: Rule, options: CompileRuleOptions): SQL {
  return groupSql(rule, options)
}

function groupSql(group: RuleGroup, options: CompileRuleOptions): SQL {
  const parts: SQL[] = []
  if (group.all) parts.push(joinAnd(group.all.map((cond) => condSql(cond, options))))
  if (group.any) parts.push(joinOr(group.any.map((cond) => condSql(cond, options))))
  if (parts.length === 0) throw new Error("rule has no conditions")
  return joinAnd(parts)
}

function condSql(cond: Cond, options: CompileRuleOptions): SQL {
  return "field" in cond ? leafSql(cond, options) : groupSql(cond, options)
}

function joinAnd(parts: SQL[]): SQL {
  const first = parts[0]
  if (!first) throw new Error("rule has no conditions")
  return parts.length === 1 ? first : sql`(${sql.join(parts, sql` AND `)})`
}

function joinOr(parts: SQL[]): SQL {
  const first = parts[0]
  if (!first) throw new Error("rule has no conditions")
  return parts.length === 1 ? first : sql`(${sql.join(parts, sql` OR `)})`
}

function compare(left: SQL, op: ">=" | "<=" | "=", value: number): SQL {
  switch (op) {
    case ">=":
      return sql`${left} >= ${value}`
    case "<=":
      return sql`${left} <= ${value}`
    case "=":
      return sql`${left} = ${value}`
  }
}

function orderScope(options: CompileRuleOptions): SQL {
  return sql`${orders.customerId} = ${customers.id} AND ${orders.channelId} = ${options.channelId}
    AND ${orders.state} <> 'cancelled'`
}

function paidScope(): SQL {
  return sql`${orders.paymentStatus} IN ('paid', 'partially_refunded')`
}

function orderCount(options: CompileRuleOptions, paidOnly: boolean): SQL {
  const paid = paidOnly ? sql`AND ${paidScope()}` : sql``
  return sql`(SELECT count(*) FROM ${orders} WHERE ${orderScope(options)} ${paid})`
}

function paidTotal(options: CompileRuleOptions, currency: string): SQL {
  return sql`(SELECT coalesce(sum(${orders.totalGross}), 0) FROM ${orders}
    WHERE ${orderScope(options)} AND ${paidScope()} AND ${orders.currency} = ${currency})`
}

function orderDate(options: CompileRuleOptions, aggregate: "max" | "min"): SQL {
  return aggregate === "max"
    ? sql`(SELECT max(${orders.placedAt}) FROM ${orders} WHERE ${orderScope(options)})`
    : sql`(SELECT min(${orders.placedAt}) FROM ${orders} WHERE ${orderScope(options)})`
}

function inList(expr: SQL, values: readonly string[]): SQL {
  const list = sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )
  return sql`${expr} IN (${list})`
}

function leafSql(cond: LeafCondition, options: CompileRuleOptions): SQL {
  switch (cond.field) {
    case "orders_count":
      return compare(orderCount(options, false), cond.op, cond.value)
    case "paid_orders_count":
      return compare(orderCount(options, true), cond.op, cond.value)
    case "total_paid":
      return compare(paidTotal(options, cond.currency), cond.op, cond.value)
    case "last_order_at":
    case "first_order_at": {
      const cutoff = options.now - cond.value * DAY_MS
      const aggregate = () => orderDate(options, cond.field === "last_order_at" ? "max" : "min")
      if (cond.op === "within_days") return sql`${aggregate()} >= ${cutoff}`
      return sql`${aggregate()} IS NOT NULL AND ${aggregate()} < ${cutoff}`
    }
    case "created_at": {
      const cutoff = options.now - cond.value * DAY_MS
      return cond.op === "within_days"
        ? sql`${customers.createdAt} >= ${cutoff}`
        : sql`${customers.createdAt} < ${cutoff}`
    }
    case "has_account":
      return cond.value ? sql`${customers.userId} IS NOT NULL` : sql`${customers.userId} IS NULL`
    case "email_verified":
      return cond.value
        ? sql`${customers.emailVerifiedAt} IS NOT NULL`
        : sql`${customers.emailVerifiedAt} IS NULL`
    case "country": {
      const country = sql`(SELECT ${addresses.country} FROM ${addresses}
        WHERE ${addresses.id} = ${customers.defaultShippingAddressId})`
      return inList(country, cond.value)
    }
    case "tag": {
      const exists = sql`EXISTS (SELECT 1 FROM ${customerTags}
        WHERE ${customerTags.customerId} = ${customers.id}
          AND ${inList(sql`${customerTags.tag}`, cond.value)})`
      return cond.op === "in" ? exists : sql`NOT ${exists}`
    }
    case "group": {
      const exists = sql`EXISTS (SELECT 1 FROM ${customerGroupMembers}
        WHERE ${customerGroupMembers.customerId} = ${customers.id}
          AND ${customerGroupMembers.groupId} IN (SELECT ${customerGroups.id} FROM ${customerGroups}
            WHERE ${inList(sql`${customerGroups.name}`, cond.value)}))`
      return cond.op === "in" ? exists : sql`NOT ${exists}`
    }
    case "source": {
      const match = inList(sql`${customers.source}`, cond.value)
      return cond.op === "in" ? match : sql`NOT ${match}`
    }
    case "consent":
      return sql`EXISTS (SELECT 1 FROM ${customerConsentState}
        WHERE ${customerConsentState.customerId} = ${customers.id}
          AND ${customerConsentState.channel} = ${cond.channel}
          AND ${customerConsentState.purpose} = ${cond.purpose}
          AND ${customerConsentState.status} = ${cond.value})`
  }
}
