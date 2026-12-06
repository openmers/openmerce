import { createAdminUser, openTestDb } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core"
import { describe, expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import type { CompiledScope } from "./compilePolicy"
import { loadScope } from "./loadScope"
import type { PolicyResource } from "./scopeFields"

const NOW = 1_700_000_000_000
const dialect = new SQLiteSyncDialect()
let policySeq = 0

function render(scope: CompiledScope): { sql: string; params: unknown[] } {
  if (scope.kind === "allowAll") throw new Error("allowAll has no condition")
  const query = dialect.sqlToQuery(scope.where)
  return { sql: query.sql.replace(/\s+/g, " "), params: query.params }
}

function insertPolicy(
  conn: Database.Database,
  input: {
    resource: PolicyResource
    roleId?: number
    adminId?: number
    condition: unknown
    active?: number
  },
): void {
  conn
    .prepare(
      `INSERT INTO access_policies
         (public_id, name, role_id, admin_id, resource, condition, active, created_at, updated_at)
       VALUES (?, 'test', ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      `pol_${String(++policySeq).padStart(10, "0")}`,
      input.roleId ?? null,
      input.adminId ?? null,
      input.resource,
      JSON.stringify(input.condition),
      input.active ?? 1,
      NOW,
      NOW,
    )
}

async function prepare() {
  const conn = openTestDb()
  const admin = await createAdminUser(conn, {
    email: "limited@example.com",
    role: { code: "orders_reader", permissions: ["orders:read"] },
    now: NOW,
  })
  const roleId = conn
    .prepare("SELECT id FROM roles WHERE code = 'orders_reader'")
    .pluck()
    .get() as number
  return { conn, db: sqlitePlatform(conn).db, adminId: admin.id, roleId }
}

describe("loadScope", () => {
  it("returns allow-all only when no policy row exists", async () => {
    const { db, adminId } = await prepare()
    expect(await loadScope(db, { id: adminId }, "orders")).toEqual({ kind: "allowAll" })
  })

  it("ignores inactive policies and other resources", async () => {
    const { conn, db, adminId } = await prepare()
    insertPolicy(conn, {
      adminId,
      resource: "orders",
      condition: { channel_id: 1 },
      active: 0,
    })
    insertPolicy(conn, {
      adminId,
      resource: "products",
      condition: { channel: 1 },
    })
    expect(await loadScope(db, { id: adminId }, "orders")).toEqual({ kind: "allowAll" })
  })

  it("reads the admin's own policy and the policies of their roles", async () => {
    const own = await prepare()
    insertPolicy(own.conn, {
      adminId: own.adminId,
      resource: "orders",
      condition: { channel_id: 1 },
    })
    expect(render(await loadScope(own.db, { id: own.adminId }, "orders"))).toEqual({
      sql: `"orders"."channel_id" = ?`,
      params: [1],
    })

    const viaRole = await prepare()
    insertPolicy(viaRole.conn, {
      roleId: viaRole.roleId,
      resource: "orders",
      condition: { assigned_to: 7 },
    })
    expect(render(await loadScope(viaRole.db, { id: viaRole.adminId }, "orders"))).toEqual({
      sql: `"orders"."assigned_admin_id" = ?`,
      params: [7],
    })
  })

  it("ANDs every matching policy so a stricter one is never widened", async () => {
    const { conn, db, adminId, roleId } = await prepare()
    insertPolicy(conn, { adminId, resource: "orders", condition: { channel_id: 1 } })
    insertPolicy(conn, { roleId, resource: "orders", condition: { assigned_to: adminId } })
    const scope = await loadScope(db, { id: adminId }, "orders")
    expect(scope.kind).toBe("condition")
    expect(render(scope)).toEqual({
      sql: `("orders"."channel_id" = ? and "orders"."assigned_admin_id" = ?)`,
      params: [1, adminId],
    })
    expect(scope.kind === "condition" && scope.fields).toEqual(["channel_id", "assigned_to"])
  })

  it("fails closed on a malformed stored condition", async () => {
    const { conn, db, adminId } = await prepare()
    insertPolicy(conn, { adminId, resource: "orders", condition: { email: "a@b.c" } })
    const scope = await loadScope(db, { id: adminId }, "orders")
    expect(scope).toMatchObject({ kind: "deny", reason: "invalid_condition" })
    expect(render(scope)).toEqual({ sql: "0 = 1", params: [] })
  })

  it("fails closed when a stored condition is empty", async () => {
    const { conn, db, adminId } = await prepare()
    insertPolicy(conn, { adminId, resource: "orders", condition: {} })
    expect(await loadScope(db, { id: adminId }, "orders")).toMatchObject({
      kind: "deny",
      reason: "empty_condition",
    })
  })
})
