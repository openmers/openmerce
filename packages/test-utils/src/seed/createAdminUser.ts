import { randomUUID } from "node:crypto"
import { hashPassword } from "better-auth/crypto"
import type Database from "better-sqlite3"

export type SeedAdminRole = {
  code: string
  permissions: readonly string[]
  /** `null` means a global role; pass a channel id for a channel-scoped role. */
  channelId?: number | null
}

export type SeedAdminUserInput = {
  /** Generated when omitted. */
  id?: number
  publicId?: string
  name?: string
  email: string
  /** Better Auth password; the helper hashes it the same way the API does. Omit for a user without login. */
  password?: string
  status?: "active" | "disabled"
  role?: SeedAdminRole
  now?: number
}

export type SeedAdminUser = { id: number; publicId: string }

function generatedPublicId(): string {
  return `adm_${randomUUID().replace(/-/g, "").slice(0, 10)}`
}

/**
 * Test seed for `admin_users` (+ optional credential account and role). No core path creates a
 * second admin (setup only creates the first one and locks itself), so the rows are written here.
 */
export async function createAdminUser(
  conn: Database.Database,
  input: SeedAdminUserInput,
): Promise<SeedAdminUser> {
  const now = input.now ?? Date.now()
  const publicId = input.publicId ?? generatedPublicId()
  const email = input.email.trim().toLowerCase()
  const write = conn.prepare(
    input.id === undefined
      ? `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      : `INSERT INTO admin_users (id, public_id, name, email, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
  const values = [
    ...(input.id === undefined ? [] : [input.id]),
    publicId,
    input.name ?? "Admin",
    email,
    input.status ?? "active",
    now,
    now,
  ]
  const id = Number(write.run(...values).lastInsertRowid)

  if (input.password !== undefined) {
    conn
      .prepare(
        `INSERT INTO admin_accounts
           (admin_user_id, provider_id, account_id, password, created_at, updated_at)
         VALUES (?, 'credential', ?, ?, ?, ?)`,
      )
      .run(id, String(id), await hashPassword(input.password), now, now)
  }

  if (input.role) {
    const roleId = Number(
      conn
        .prepare(
          `INSERT INTO roles (public_id, code, name, is_system, created_at, updated_at)
           VALUES (?, ?, ?, 0, ?, ?)`,
        )
        .run(`rol_${input.role.code}`, input.role.code, input.role.code, now, now).lastInsertRowid,
    )
    const permission = conn.prepare(
      "INSERT INTO role_permissions (role_id, permission, created_at) VALUES (?, ?, ?)",
    )
    for (const code of input.role.permissions) permission.run(roleId, code, now)
    conn
      .prepare(
        `INSERT INTO admin_role_assignments (admin_user_id, role_id, channel_id, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(id, roleId, input.role.channelId ?? null, now)
  }

  return { id, publicId }
}
