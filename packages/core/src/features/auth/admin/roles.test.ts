import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { accessHarness } from "./__testing__/harness"
import { getRole, listRoles } from "./roleQueries"
import { createRole, deleteRole, updateRole } from "./roleWrites"
import { setRolePermissions } from "./setRolePermissions"

const superAdminId = (s: Awaited<ReturnType<typeof accessHarness>>) =>
  s.db.prepare("SELECT public_id FROM roles WHERE code = 'SuperAdmin'").pluck().get() as string

describeOnTargets("admin roles", (getDb) => {
  it("creates, lists, renames and deletes a role with audit rows", async () => {
    const s = await accessHarness(getDb())
    const { publicId } = await createRole(s.owner, {
      code: "editor",
      name: "Editor",
      permissions: ["products:write", "products:read", "products:read"],
    })
    expect(publicId).toMatch(/^rol_/)
    expect(await getRole(s.p, publicId)).toMatchObject({
      code: "editor",
      isSystem: false,
      permissions: ["products:read", "products:write"],
      assignmentCount: 0,
    })
    expect((await listRoles(s.p)).map((r) => r.code)).toEqual(["SuperAdmin", "editor"])

    await updateRole(s.owner, { publicId, patch: { name: "Catalog editor", description: "x" } })
    expect(await getRole(s.p, publicId)).toMatchObject({ name: "Catalog editor", description: "x" })

    await deleteRole(s.owner, { publicId })
    expect(await getRole(s.p, publicId)).toBeNull()
    expect(s.count("role_permissions")).toBe(0)
    expect(s.count("audit_log", "action = 'roles:write'")).toBe(3)
  })

  it("rejects unknown permissions, duplicate and reserved codes", async () => {
    const s = await accessHarness(getDb())
    const bad = createRole(s.owner, { code: "x", name: "X", permissions: ["nope:read"] })
    await expect(bad).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await createRole(s.owner, { code: "x", name: "X" })
    await expect(createRole(s.owner, { code: "x", name: "Y" })).rejects.toMatchObject({
      code: "CONFLICT",
    })
    await expect(createRole(s.owner, { code: "SuperAdmin", name: "S" })).rejects.toMatchObject({
      code: "CONFLICT",
    })
  })

  it("leaves the SuperAdmin role untouched", async () => {
    const s = await accessHarness(getDb())
    const publicId = superAdminId(s)
    for (const call of [
      updateRole(s.owner, { publicId, patch: { name: "Root" } }),
      deleteRole(s.owner, { publicId }),
      setRolePermissions(s.owner, { publicId, permissions: ["orders:read"] }),
    ]) {
      await expect(call).rejects.toMatchObject({ code: "SYSTEM_ROLE" })
    }
  })

  it("refuses to delete a role while it is assigned", async () => {
    const s = await accessHarness(getDb())
    await s.seedAdmin("a@example.com", { code: "ops", permissions: [], channelId: null })
    await expect(deleteRole(s.owner, { publicId: "rol_ops" })).rejects.toMatchObject({
      code: "CONFLICT",
    })
    expect(await getRole(s.p, "rol_ops")).not.toBeNull()
  })

  it("replacing permissions bumps every holder's session in the same write", async () => {
    const s = await accessHarness(getDb())
    const a = await s.seedAdmin("a@example.com", {
      code: "ops",
      permissions: ["orders:read"],
      channelId: s.main,
    })
    const other = await s.seedAdmin("b@example.com")
    const result = await setRolePermissions(s.owner, {
      publicId: "rol_ops",
      permissions: ["orders:read", "orders:write"],
    })
    expect(result.permissions).toEqual(["orders:read", "orders:write"])
    expect(s.sessionVersion(a.id)).toBe(1)
    expect(s.sessionVersion(other.id)).toBe(0)
    expect(s.sessionVersion(1)).toBe(0)
    expect((await s.actorOf(a.id, s.main))?.permissions.has("orders:write")).toBe(true)

    // Same set again: nothing written.
    await setRolePermissions(s.owner, {
      publicId: "rol_ops",
      permissions: ["orders:write", "orders:read"],
    })
    expect(s.sessionVersion(a.id)).toBe(1)
  })

  it("a channel-bound role manager cannot add a permission they lack or change a role used elsewhere", async () => {
    const s = await accessHarness(getDb())
    const manager = await s.seedAdmin("m@example.com", {
      code: "manager",
      permissions: ["roles:write", "orders:read", "orders:write"],
      channelId: s.second,
    })
    await s.seedAdmin("a@example.com", { code: "clerk", permissions: [], channelId: s.second })
    await s.seedAdmin("b@example.com", { code: "global", permissions: [], channelId: null })

    await setRolePermissions(manager.ctx, { publicId: "rol_clerk", permissions: ["orders:read"] })
    const lacking = setRolePermissions(manager.ctx, {
      publicId: "rol_clerk",
      permissions: ["orders:read", "orders:delete"],
    })
    await expect(lacking).rejects.toMatchObject({ code: "FORBIDDEN" })
    const everywhere = setRolePermissions(manager.ctx, {
      publicId: "rol_global",
      permissions: ["orders:read"],
    })
    await expect(everywhere).rejects.toMatchObject({ code: "FORBIDDEN" })
    expect((await getRole(s.p, "rol_clerk"))?.permissions).toEqual(["orders:read"])
  })
})
