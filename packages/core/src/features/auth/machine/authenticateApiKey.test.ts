import { describeOnTargets } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { accessHarness, NOW } from "../admin/__testing__/harness"
import { resolvePermissions } from "../permissions/resolvePermissions"
import { createApiKey, listApiKeys } from "./apiKeys"
import {
  API_KEY_LAST_USED_INTERVAL_MS,
  authenticateApiKey,
  keyAssignments,
} from "./authenticateApiKey"

describe("keyAssignments", () => {
  const issuer = [
    { roleCode: "editor", channelId: 1, permissions: ["orders:read", "orders:write"] },
    { roleCode: "viewer", channelId: null, permissions: ["products:read"] },
  ]
  const held = (channelIds: number[] | null, channelId: number) =>
    [
      ...resolvePermissions(
        keyAssignments(["orders:write", "products:read"], channelIds, issuer),
        channelId,
      ),
    ].sort()

  it("keeps per channel only what both the key and the issuer hold", () => {
    expect(held(null, 1)).toEqual(["orders:write", "products:read"])
    expect(held(null, 2)).toEqual(["products:read"])
    expect(held([2], 2)).toEqual(["products:read"])
    expect(held([2], 1)).toEqual([])
  })

  it("passes the key's permissions through a SuperAdmin issuer", () => {
    const owner = [{ roleCode: "SuperAdmin", channelId: null, permissions: [] }]
    const set = resolvePermissions(keyAssignments(["orders:read"], [3], owner), 3)
    expect([...set]).toEqual(["orders:read"])
  })
})

describeOnTargets("authenticateApiKey", (getDb) => {
  it("refuses an expired key and rejects a past expiry on create", async () => {
    const s = await accessHarness(getDb())
    await expect(
      createApiKey(s.owner, { name: "x", permissions: ["orders:read"], expiresAt: NOW }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    const { key } = await createApiKey(s.owner, {
      name: "x",
      permissions: ["orders:read"],
      expiresAt: NOW + 1000,
    })
    expect((await listApiKeys(s.p))[0]?.expiresAt).toBe(NOW + 1000)
    expect(await authenticateApiKey(s.p, key, NOW + 999)).not.toBeNull()
    expect(await authenticateApiKey(s.p, key, NOW + 1000)).toBeNull()
  })

  it("records last use at most once per interval", async () => {
    const s = await accessHarness(getDb())
    const { key } = await createApiKey(s.owner, { name: "x", permissions: ["orders:read"] })
    const lastUsed = async () => (await listApiKeys(s.p))[0]?.lastUsedAt
    expect(await lastUsed()).toBeNull()
    await authenticateApiKey(s.p, key, NOW)
    expect(await lastUsed()).toBe(NOW)
    await authenticateApiKey(s.p, key, NOW + API_KEY_LAST_USED_INTERVAL_MS - 1)
    expect(await lastUsed()).toBe(NOW)
    await authenticateApiKey(s.p, key, NOW + API_KEY_LAST_USED_INTERVAL_MS)
    expect(await lastUsed()).toBe(NOW + API_KEY_LAST_USED_INTERVAL_MS)
  })

  it("shrinks with the issuer's grants and stops when the issuer is suspended", async () => {
    const s = await accessHarness(getDb())
    const manager = await s.seedAdmin("m@example.com", {
      code: "keys",
      permissions: ["apiKeys:write", "orders:read", "products:read"],
      channelId: s.main,
    })
    const { key } = await createApiKey(manager.ctx, {
      name: "x",
      permissions: ["orders:read", "products:read"],
      channelIds: ["chn_main"],
    })
    const held = async () => {
      const principal = await authenticateApiKey(s.p, key, NOW)
      return principal && [...resolvePermissions(principal.assignments, s.main)].sort()
    }
    expect(await held()).toEqual(["orders:read", "products:read"])

    s.db
      .prepare(
        "DELETE FROM role_permissions WHERE permission = 'orders:read' AND role_id = (SELECT id FROM roles WHERE code = 'keys')",
      )
      .run()
    expect(await held()).toEqual(["products:read"])

    s.db.prepare("UPDATE admin_users SET status = 'suspended' WHERE id = ?").run(manager.id)
    expect(await held()).toBeNull()
  })
})
