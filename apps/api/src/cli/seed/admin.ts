import {
  auditStatement,
  createFirstAdmin,
  getSetupCompletedAt,
  type Platform,
} from "@openmers/core"
import { adminAccounts, adminRoleAssignments, adminUsers, roles } from "@openmers/db"
import { hashPassword } from "better-auth/crypto"
import { eq, sql } from "drizzle-orm"
import { SEED } from "./constants"

export type DevAdminInput = { email: string; name: string; password: string }

export type EnsuredAdmin = { id: number; created: boolean }

/** Numeric id of the seeded admin; the audit actor needs it. */
async function idByEmail(platform: Platform, email: string): Promise<number> {
  const [row] = await platform.db
    .select({ id: adminUsers.id })
    .from(adminUsers)
    .where(eq(adminUsers.email, email))
    .limit(1)
  if (!row) throw new Error(`seeded admin missing: ${email}`)
  return Number(row.id)
}

/**
 * A second admin cannot be created through core (setup locks its single slot and an invite token is
 * not returned), so an already-setup database gets the same rows the setup path writes.
 */
async function createExtraAdmin(
  platform: Platform,
  input: DevAdminInput,
  now: number,
): Promise<void> {
  const [role] = await platform.db
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.code, "SuperAdmin"))
    .limit(1)
  if (!role) throw new Error("SuperAdmin role missing; run setup first")
  const adminId = sql`(SELECT ${adminUsers.id} FROM ${adminUsers} WHERE ${adminUsers.email} = ${input.email})`
  const publicId = "adm_dev_seed"
  const passwordHash = await hashPassword(input.password)
  await platform.atomic([
    platform.db
      .insert(adminUsers)
      .values({
        publicId,
        name: input.name,
        email: input.email,
        emailVerified: true,
        status: "active",
        createdAt: new Date(now),
        updatedAt: new Date(now),
      })
      .toSQL(),
    platform.db
      .insert(adminAccounts)
      .values({
        adminUserId: adminId,
        providerId: "credential",
        accountId: sql`CAST(${adminId} AS TEXT)`,
        password: passwordHash,
        createdAt: new Date(now),
        updatedAt: new Date(now),
      })
      .toSQL(),
    platform.db
      .insert(adminRoleAssignments)
      .values({ adminUserId: adminId, roleId: role.id, channelId: null, createdAt: now })
      .toSQL(),
    auditStatement(
      platform.db,
      {
        actor: { type: "system" },
        action: "admins:setup",
        entityType: "admin_user",
        entityPublicId: publicId,
      },
      now,
    ),
  ])
}

/**
 * The dev admin is created only once: an existing account is left as-is, so a re-run never changes
 * the password (a generated password is printed once by the caller on the creating run).
 */
export async function ensureDevAdmin(
  platform: Platform,
  input: DevAdminInput,
  now: number,
  log: (line: string) => void,
): Promise<EnsuredAdmin> {
  const [existing] = await platform.db
    .select({ id: adminUsers.id })
    .from(adminUsers)
    .where(eq(adminUsers.email, input.email))
    .limit(1)
  if (existing) return { id: Number(existing.id), created: false }

  if ((await getSetupCompletedAt(platform)) === null) {
    const result = await createFirstAdmin(
      platform,
      {
        name: input.name,
        email: input.email,
        passwordHash: await hashPassword(input.password),
        requestId: SEED.requestId,
      },
      now,
    )
    if (!result.ok) throw new Error("setup completed while seeding the dev admin")
    log(`created super admin ${input.email}`)
    return { id: await idByEmail(platform, input.email), created: true }
  }

  await createExtraAdmin(platform, input, now)
  log(`created super admin ${input.email}`)
  return { id: await idByEmail(platform, input.email), created: true }
}
