import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core"
import { describe, expect, it } from "vitest"
import { type CompiledScope, compilePolicy, MAX_LIST_VALUES } from "./compilePolicy"
import { AccessPolicyError } from "./errors"

const dialect = new SQLiteSyncDialect()

/** Rendered SQL with whitespace collapsed, plus the bound parameters in order. */
function render(scope: CompiledScope): { sql: string; params: unknown[] } {
  if (scope.kind === "allowAll") throw new Error("allowAll has no condition")
  const query = dialect.sqlToQuery(scope.where)
  return { sql: query.sql.replace(/\s+/g, " "), params: query.params }
}

function code(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (error instanceof AccessPolicyError) return error.code
    throw error
  }
  throw new Error("expected an AccessPolicyError")
}

describe("compilePolicy: column operators", () => {
  it("binds a shorthand value as eq", () => {
    expect(render(compilePolicy("orders", { assigned_to: 7 }))).toEqual({
      sql: `"orders"."assigned_admin_id" = ?`,
      params: [7],
    })
  })

  it("binds an explicit ne", () => {
    const { sql, params } = render(compilePolicy("orders", { channel_id: { op: "ne", value: 1 } }))
    expect(sql).toBe(`"orders"."channel_id" <> ?`)
    expect(params).toEqual([1])
  })

  it("turns a shorthand array into in", () => {
    const { sql, params } = render(compilePolicy("orders", { company_id: [4, 5] }))
    expect(sql).toBe(`("orders"."company_id" = ? OR "orders"."company_id" = ?)`)
    expect(params).toEqual([4, 5])
  })

  it("negates not_in", () => {
    const { sql, params } = render(
      compilePolicy("customers", { assigned_to: { op: "not_in", value: [2, 3] } }),
    )
    expect(sql).toBe(
      `NOT ("customers"."assigned_admin_id" = ? OR "customers"."assigned_admin_id" = ?)`,
    )
    expect(params).toEqual([2, 3])
  })

  it("renders is_null from a shorthand null and from an explicit operator", () => {
    expect(render(compilePolicy("orders", { shipping_region: null })).sql).toBe(
      `"orders"."shipping_region" is null`,
    )
    expect(render(compilePolicy("orders", { shipping_region: { op: "is_null" } })).sql).toBe(
      `"orders"."shipping_region" is null`,
    )
  })

  it("renders is_not_null", () => {
    expect(render(compilePolicy("orders", { company_id: { op: "is_not_null" } })).sql).toBe(
      `"orders"."company_id" is not null`,
    )
  })

  it("ANDs every field of the condition", () => {
    const { sql, params } = render(
      compilePolicy("orders", { channel_id: 1, shipping_region: "marmara" }),
    )
    expect(sql).toBe(`"orders"."channel_id" = ? AND "orders"."shipping_region" = ?`)
    expect(params).toEqual([1, "marmara"])
  })
})

describe("compilePolicy: membership fields", () => {
  it("binds the customer channel as EXISTS on the link table", () => {
    const { sql, params } = render(compilePolicy("customers", { channel: 3 }))
    expect(sql).toContain(`EXISTS (SELECT 1 FROM "customer_channels"`)
    expect(sql).toContain(`"customer_channels"."customer_id" = "customers"."id"`)
    expect(sql).toContain(`"customer_channels"."channel_id" = ?`)
    expect(params).toEqual([3])
  })

  it("negates membership instead of inverting the value", () => {
    const { sql, params } = render(compilePolicy("customers", { channel: { op: "ne", value: 3 } }))
    expect(sql.startsWith("NOT (")).toBe(true)
    expect(params).toEqual([3])
  })

  it("treats is_null on a membership as no link rows", () => {
    const { sql, params } = render(compilePolicy("customers", { group_id: null }))
    expect(sql.startsWith("NOT (")).toBe(true)
    expect(sql).not.toContain("= ?")
    expect(params).toEqual([])
  })

  it("reaches a product collection through its variants", () => {
    const { sql, params } = render(compilePolicy("products", { collection_id: 9 }))
    expect(sql).toContain(`"collection_variants"`)
    expect(sql).toContain(`"product_variants"`)
    expect(params).toEqual([9])
  })
})

describe("compilePolicy: closed schema", () => {
  it("rejects a field outside the scope table", () => {
    expect(code(() => compilePolicy("orders", { email: "a@b.c" }))).toBe("UNKNOWN_FIELD")
  })

  it("rejects an unknown operator", () => {
    expect(code(() => compilePolicy("orders", { channel_id: { op: "like", value: "%1%" } }))).toBe(
      "UNKNOWN_OPERATOR",
    )
  })

  it("rejects resources that have no scope table yet", () => {
    expect(code(() => compilePolicy("companies", { channel_id: 1 }))).toBe("UNKNOWN_RESOURCE")
    expect(code(() => compilePolicy("quotes", { channel_id: 1 }))).toBe("UNKNOWN_RESOURCE")
  })

  it("rejects invalid values and shapes", () => {
    expect(code(() => compilePolicy("orders", { channel_id: true }))).toBe("INVALID_VALUE")
    expect(code(() => compilePolicy("orders", { channel_id: {} }))).toBe("INVALID_VALUE")
    expect(code(() => compilePolicy("orders", { channel_id: [1, null] }))).toBe("INVALID_VALUE")
    expect(code(() => compilePolicy("orders", { channel_id: [] }))).toBe("INVALID_VALUE")
    expect(code(() => compilePolicy("orders", { channel_id: { op: "is_null", value: 1 } }))).toBe(
      "INVALID_VALUE",
    )
    expect(code(() => compilePolicy("orders", [1]))).toBe("INVALID_VALUE")
    expect(code(() => compilePolicy("orders", null))).toBe("INVALID_VALUE")
  })

  it("caps in-lists", () => {
    const values = Array.from({ length: MAX_LIST_VALUES + 1 }, (_, i) => i + 1)
    expect(code(() => compilePolicy("orders", { company_id: values }))).toBe("INVALID_VALUE")
  })

  it("denies an empty condition instead of allowing everything", () => {
    const scope = compilePolicy("orders", {})
    expect(scope.kind).toBe("deny")
    expect(render(scope)).toEqual({ sql: "0 = 1", params: [] })
  })

  it("keeps injection-looking values as parameters", () => {
    const hostile = `' OR 1=1; DROP TABLE "orders"; --`
    const { sql, params } = render(compilePolicy("orders", { shipping_region: hostile }))
    expect(sql).toBe(`"orders"."shipping_region" = ?`)
    expect(sql).not.toContain("DROP")
    expect(params).toEqual([hostile])
    const list = render(compilePolicy("orders", { shipping_region: [hostile] }))
    expect(list.params).toEqual([hostile])
    expect(list.sql).not.toContain("DROP")
  })
})
