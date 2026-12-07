import { describe, expect, it } from "vitest"
import { CORE_PERMISSIONS } from "../permissions/registry"
import { canGrant, heldIn, roleGrants } from "./escalation"

const bound = (channelId: number | null, permissions: string[]) => ({
  roleCode: "custom",
  channelId,
  permissions,
})
const superAdmin = { roleCode: "SuperAdmin", channelId: null, permissions: [] }

describe("escalation rule", () => {
  it("a channel-bound admin grants only in that channel and only what they hold", () => {
    const actor = [bound(2, ["admins:write", "orders:read", "orders:write"])]
    expect(canGrant(actor, ["orders:read"], 2, "admins:write")).toBe(true)
    expect(canGrant(actor, ["orders:read"], 1, "admins:write")).toBe(false)
    expect(canGrant(actor, ["orders:read"], null, "admins:write")).toBe(false)
    expect(canGrant(actor, ["orders:delete"], 2, "admins:write")).toBe(false)
  })

  it("needs the management permission itself in the target scope", () => {
    const actor = [bound(2, ["admins:write"]), bound(3, ["orders:read"])]
    expect(canGrant(actor, ["orders:read"], 3, "admins:write")).toBe(false)
  })

  it("a null scope counts only null-channel assignments", () => {
    const actor = [bound(null, ["admins:write"]), bound(2, ["orders:read"])]
    expect(heldIn(actor, null).has("orders:read")).toBe(false)
    expect(canGrant(actor, ["orders:read"], null, "admins:write")).toBe(false)
    expect(canGrant(actor, ["orders:read"], 2, "admins:write")).toBe(true)
  })

  it("SuperAdmin everywhere grants anything, including SuperAdmin", () => {
    const all = roleGrants({ code: "SuperAdmin", permissions: [] })
    expect(all).toEqual(expect.arrayContaining([...CORE_PERMISSIONS]))
    expect(canGrant([superAdmin], all, null, "admins:write")).toBe(true)
    const channelSuper = [{ ...superAdmin, channelId: 2 }]
    expect(canGrant(channelSuper, all, 2, "admins:write")).toBe(true)
    expect(canGrant(channelSuper, all, null, "admins:write")).toBe(false)
  })

  it("unknown permission codes on a role grant nothing and need nothing", () => {
    expect(roleGrants({ code: "x", permissions: ["orders:read", "gone:app"] })).toEqual([
      "orders:read",
    ])
  })
})
