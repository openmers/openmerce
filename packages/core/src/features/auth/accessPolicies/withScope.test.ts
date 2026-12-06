import { customers, orders, products } from "@openmers/db"
import { eq } from "drizzle-orm"
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core"
import { describe, expect, it } from "vitest"
import { allowAllScope, type CompiledScope, compilePolicy } from "./compilePolicy"
import { AccessPolicyError } from "./errors"
import { type ScopeTarget, withScope } from "./withScope"

const dialect = new SQLiteSyncDialect()

function code(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (error instanceof AccessPolicyError) return error.code
    throw error
  }
  throw new Error("expected an AccessPolicyError")
}

function render(where: ScopeTarget<typeof orders>["where"]): { sql: string; params: unknown[] } {
  if (!where) throw new Error("no where clause")
  const query = dialect.sqlToQuery(where)
  return { sql: query.sql.replace(/\s+/g, " "), params: query.params }
}

describe("withScope", () => {
  it("refuses to run without a compiled scope", () => {
    expect(code(() => withScope(undefined, { table: orders }))).toBe("SCOPE_REQUIRED")
    expect(code(() => withScope(null, { table: orders }))).toBe("SCOPE_REQUIRED")
    expect(code(() => withScope({} as CompiledScope, { table: orders }))).toBe("SCOPE_REQUIRED")
    expect(
      code(() => withScope({ kind: "condition" } as unknown as CompiledScope, { table: orders })),
    ).toBe("SCOPE_REQUIRED")
  })

  it("refuses another resource's scope on this table", () => {
    const scope = compilePolicy("orders", { channel_id: 1 })
    expect(code(() => withScope(scope, { table: customers }))).toBe("SCOPE_MISMATCH")
    expect(code(() => withScope(scope, { table: products }))).toBe("SCOPE_MISMATCH")
  })

  it("keeps the endpoint filters and adds the scope", () => {
    const scope = compilePolicy("orders", { assigned_to: 7 })
    const scoped = withScope(scope, { table: orders, where: eq(orders.state, "placed") })
    expect(scoped.table).toBe(orders)
    expect(render(scoped.where)).toEqual({
      sql: `("orders"."state" = ? and "orders"."assigned_admin_id" = ?)`,
      params: ["placed", 7],
    })
  })

  it("uses the scope alone when the endpoint has no filters", () => {
    const scope = compilePolicy("orders", { channel_id: 1 })
    expect(render(withScope(scope, { table: orders }).where)).toEqual({
      sql: `"orders"."channel_id" = ?`,
      params: [1],
    })
  })

  it("leaves an explicit allow-all scope unrestricted", () => {
    const filter = eq(orders.state, "placed")
    expect(withScope(allowAllScope(), { table: orders, where: filter }).where).toBe(filter)
    expect(withScope(allowAllScope(), { table: customers }).where).toBeUndefined()
    // no scope table exists for every resource; allow-all still may run
    expect(withScope(allowAllScope(), { table: products }).where).toBeUndefined()
  })

  it("denies every row for an empty condition", () => {
    const scoped = withScope(compilePolicy("orders", {}), {
      table: orders,
      where: eq(orders.state, "placed"),
    })
    expect(render(scoped.where)).toEqual({
      sql: `("orders"."state" = ? and 0 = 1)`,
      params: ["placed"],
    })
  })
})
