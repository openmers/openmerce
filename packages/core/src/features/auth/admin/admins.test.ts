import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { consumeAdminPasswordReset, requestAdminPasswordReset } from "../adminPasswordReset"
import { createAdminInvite } from "../invites"
import { CORE_PERMISSIONS } from "../permissions/registry"
import { accessHarness, NOW } from "./__testing__/harness"
import { getAdmin, listAdmins } from "./adminQueries"
import { assignRole, resolveGrants, unassignRole } from "./assignments"
import { createRole } from "./roleWrites"
import { setAdminStatus } from "./setAdminStatus"

describeOnTargets("admin users", (getDb) => {
  it("assigns and unassigns a role, bumping the target's session and auditing each change", async () => {
    const s = await accessHarness(getDb())
    const target = await s.seedAdmin("t@example.com")
    const { publicId: roleId } = await createRole(s.owner, {
      code: "viewer",
      name: "Viewer",
      permissions: ["orders:read"],
    })
    const input = { adminId: target.publicId, roleId, channelId: "chn_second" }

    await assignRole(s.owner, input)
    expect(s.sessionVersion(target.id)).toBe(1)
    expect((await getAdmin(s.p, target.publicId))?.assignments).toEqual([
      { roleId, roleCode: "viewer", channelId: "chn_second" },
    ])
    const actor = await s.actorOf(target.id, s.second)
    expect(actor?.permissions.has("orders:read")).toBe(true)

    // Assigning the same pair again writes nothing.
    await assignRole(s.owner, input)
    expect(s.sessionVersion(target.id)).toBe(1)

    await unassignRole(s.owner, input)
    expect(s.sessionVersion(target.id)).toBe(2)
    expect((await getAdmin(s.p, target.publicId))?.assignments).toEqual([])
    expect(s.count("audit_log", "action = 'admins:write'")).toBe(2)
    await expect(unassignRole(s.owner, input)).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("lists every admin with assignments", async () => {
    const s = await accessHarness(getDb())
    await s.seedAdmin("t@example.com", { code: "ops", permissions: [], channelId: s.main })
    const admins = await listAdmins(s.p)
    expect(admins.map((a) => [a.email, a.assignments.map((x) => x.channelId)])).toEqual([
      ["owner@example.com", [null]],
      ["t@example.com", ["chn_main"]],
    ])
    expect(await getAdmin(s.p, "adm_missing")).toBeNull()
  })

  it("enforces the escalation rule for a channel-bound admin", async () => {
    const s = await accessHarness(getDb())
    const manager = await s.seedAdmin("m@example.com", {
      code: "manager",
      permissions: ["admins:write", "orders:read"],
      channelId: s.second,
    })
    const target = await s.seedAdmin("t@example.com")
    const viewer = await createRole(s.owner, {
      code: "viewer",
      name: "V",
      permissions: ["orders:read"],
    })
    const writer = await createRole(s.owner, {
      code: "writer",
      name: "W",
      permissions: ["orders:write"],
    })
    const grant = (roleId: string, channelId: string | null) =>
      assignRole(manager.ctx, { adminId: target.publicId, roleId, channelId })

    await grant(viewer.publicId, "chn_second")
    for (const denied of [
      grant(viewer.publicId, "chn_main"),
      grant(viewer.publicId, null),
      grant(writer.publicId, "chn_second"),
      grant(
        s.db
          .prepare("SELECT public_id FROM roles WHERE code = 'SuperAdmin'")
          .pluck()
          .get() as string,
        "chn_second",
      ),
    ]) {
      await expect(denied).rejects.toMatchObject({ code: "FORBIDDEN" })
    }
    // Nor can they take away the owner's SuperAdmin or suspend the owner.
    const owner = (await listAdmins(s.p))[0]
    const superRef = owner?.assignments[0]
    if (!owner || !superRef) throw new Error("owner missing")
    await expect(
      unassignRole(manager.ctx, { adminId: owner.publicId, ...superRef }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(
      setAdminStatus(manager.ctx, { adminId: owner.publicId, status: "suspended" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    expect((await getAdmin(s.p, target.publicId))?.assignments).toHaveLength(1)
  })

  it("an admin cannot change their own roles or status", async () => {
    const s = await accessHarness(getDb())
    const owner = (await listAdmins(s.p))[0]
    const ref = owner?.assignments[0]
    if (!owner || !ref) throw new Error("owner missing")
    await expect(
      assignRole(s.owner, { adminId: owner.publicId, roleId: ref.roleId, channelId: "chn_main" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(
      setAdminStatus(s.owner, { adminId: owner.publicId, status: "suspended" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
  })

  it("the database refuses to remove the last SuperAdmin assignment", async () => {
    const s = await accessHarness(getDb())
    const root = await s.seedAdmin("r@example.com", {
      code: "everything",
      permissions: [...CORE_PERMISSIONS],
      channelId: null,
    })
    const owner = (await listAdmins(s.p))[0]
    const ref = owner?.assignments[0]
    if (!owner || !ref) throw new Error("owner missing")
    await expect(unassignRole(root.ctx, { adminId: owner.publicId, ...ref })).rejects.toMatchObject(
      { code: "LAST_SUPERADMIN" },
    )
    expect(s.sessionVersion(1)).toBe(0)
    expect(s.count("audit_log", "action = 'admins:write'")).toBe(0)
  })

  it("suspends and reactivates an admin; an invited admin is refused", async () => {
    const s = await accessHarness(getDb())
    const target = await s.seedAdmin("t@example.com", {
      code: "ops",
      permissions: ["orders:read"],
      channelId: s.main,
    })
    await setAdminStatus(s.owner, { adminId: target.publicId, status: "suspended" })
    expect((await getAdmin(s.p, target.publicId))?.status).toBe("suspended")
    expect(s.sessionVersion(target.id)).toBe(1)
    expect(await s.actorOf(target.id, s.main)).toBeNull()

    await setAdminStatus(s.owner, { adminId: target.publicId, status: "active" })
    expect(s.sessionVersion(target.id)).toBe(2)
    expect(await s.actorOf(target.id, s.main)).not.toBeNull()

    s.db.prepare("UPDATE admin_users SET status = 'invited' WHERE id = ?").run(target.id)
    await expect(
      setAdminStatus(s.owner, { adminId: target.publicId, status: "active" }),
    ).rejects.toMatchObject({ code: "CONFLICT" })
  })

  it("suspension retires the reset link and reactivation does not revive it", async () => {
    const s = await accessHarness(getDb())
    const target = await s.seedAdmin("t@example.com")
    await requestAdminPasswordReset(s.p, { email: "t@example.com" }, NOW)
    const payload = s.db
      .prepare("SELECT payload FROM outbox WHERE event = 'admin.password_reset' ORDER BY id DESC")
      .pluck()
      .get() as string
    const token = (JSON.parse(payload) as { token: string }).token

    await setAdminStatus(s.owner, { adminId: target.publicId, status: "suspended" })
    expect(s.count("admin_invites", "accepted_at IS NULL")).toBe(0)
    expect(await consumeAdminPasswordReset(s.p, token, NOW + 1)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })

    await setAdminStatus(s.owner, { adminId: target.publicId, status: "active" })
    expect(await consumeAdminPasswordReset(s.p, token, NOW + 2)).toEqual({
      ok: false,
      code: "INVALID_OR_EXPIRED",
    })
  })

  it("an invite carries escalation-checked assignments that the invited admin holds", async () => {
    const s = await accessHarness(getDb())
    const manager = await s.seedAdmin("m@example.com", {
      code: "manager",
      permissions: ["admins:write", "orders:read"],
      channelId: s.second,
    })
    const viewer = await createRole(s.owner, { code: "v", name: "V", permissions: ["orders:read"] })
    await expect(
      resolveGrants(manager.ctx, [{ roleId: viewer.publicId, channelId: "chn_main" }]),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })

    const assignments = await resolveGrants(manager.ctx, [
      { roleId: viewer.publicId, channelId: "chn_second" },
    ])
    const invite = await createAdminInvite(s.p, { email: "new@example.com", assignments }, NOW)
    if (!invite.ok) throw new Error("invite failed")
    expect(await getAdmin(s.p, invite.adminPublicId)).toMatchObject({
      status: "invited",
      assignments: [{ roleId: viewer.publicId, channelId: "chn_second" }],
    })
    // Re-inviting with the same assignment does not duplicate it.
    await createAdminInvite(s.p, { email: "new@example.com", assignments }, NOW + 1)
    expect((await getAdmin(s.p, invite.adminPublicId))?.assignments).toHaveLength(1)
  })
})
