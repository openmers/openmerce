import type Database from "better-sqlite3"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { openMigratedDb } from "../testing/sqlite"

// 0026_superadmin-guard (roadmap 01, item 11.3): real better-sqlite3 :memory:, all migrations applied.
let db: Database.Database
beforeEach(() => {
  db = openMigratedDb()
})
afterEach(() => db.close())

const NOW = 1_700_000_000_000
const run = (sql: string, ...args: unknown[]) => db.prepare(sql).run(...args).lastInsertRowid

const insertAdmin = (n: number) =>
  run(
    `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
     VALUES (?, ?, ?, 'active', ?, ?)`,
    `adm_${n}`,
    `A${n}`,
    `a${n}@example.com`,
    NOW,
    NOW,
  )

const insertRole = (code: string, isSystem = 0) =>
  run(
    `INSERT INTO roles (public_id, code, name, is_system, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    `role_${code}`,
    code,
    code,
    isSystem,
    NOW,
    NOW,
  )

const assign = (adminId: unknown, roleId: unknown) =>
  run(
    `INSERT INTO admin_role_assignments (admin_user_id, role_id, channel_id, created_at)
     VALUES (?, ?, NULL, ?)`,
    adminId,
    roleId,
    NOW,
  )

const assignSuperAdmin = () => {
  const roleId = insertRole("SuperAdmin", 1)
  const adminId = insertAdmin(1)
  return { roleId, assignmentId: assign(adminId, roleId) }
}

describe("roles: SuperAdmin is protected", () => {
  it("deleting the SuperAdmin role is rejected", () => {
    const { roleId } = assignSuperAdmin()
    expect(() => run("DELETE FROM roles WHERE id = ?", roleId)).toThrow(/SUPERADMIN_PROTECTED/)
  })

  it("changing the SuperAdmin code is rejected", () => {
    const { roleId } = assignSuperAdmin()
    expect(() => run("UPDATE roles SET code = 'Owner' WHERE id = ?", roleId)).toThrow(
      /SUPERADMIN_PROTECTED/,
    )
    expect(db.prepare("SELECT code FROM roles WHERE id = ?").pluck().get(roleId)).toBe("SuperAdmin")
  })

  it("clearing the SuperAdmin system flag is rejected", () => {
    const { roleId } = assignSuperAdmin()
    expect(() => run("UPDATE roles SET is_system = 0 WHERE id = ?", roleId)).toThrow(
      /SUPERADMIN_PROTECTED/,
    )
  })

  it("removing one of two SuperAdmin assignments succeeds", () => {
    const { roleId } = assignSuperAdmin()
    const secondAdmin = insertAdmin(2)
    const secondAssignment = assign(secondAdmin, roleId)
    const firstAssignment = db
      .prepare("SELECT id FROM admin_role_assignments WHERE id <> ?")
      .pluck()
      .get(secondAssignment) as number

    expect(() =>
      run("DELETE FROM admin_role_assignments WHERE id = ?", firstAssignment),
    ).not.toThrow()
    expect(
      db
        .prepare("SELECT COUNT(*) FROM admin_role_assignments WHERE role_id = ?")
        .pluck()
        .get(roleId),
    ).toBe(1)
  })

  it("removing the last SuperAdmin assignment is rejected", () => {
    const { roleId } = assignSuperAdmin()
    expect(() => run("DELETE FROM admin_role_assignments WHERE role_id = ?", roleId)).toThrow(
      /LAST_SUPERADMIN/,
    )
  })

  it("other roles and their assignments are unaffected", () => {
    assignSuperAdmin()
    const editorId = insertRole("Editor")
    const assignmentId = assign(insertAdmin(3), editorId)

    expect(() => run("DELETE FROM admin_role_assignments WHERE id = ?", assignmentId)).not.toThrow()
    expect(() => run("DELETE FROM roles WHERE id = ?", editorId)).not.toThrow()
    expect(db.prepare("SELECT COUNT(*) FROM roles WHERE id = ?").pluck().get(editorId)).toBe(0)
  })
})
