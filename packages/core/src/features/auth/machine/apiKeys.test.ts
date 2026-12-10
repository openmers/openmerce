import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { accessHarness } from "../admin/__testing__/harness"
import { createApiKey, listApiKeys, revokeApiKey } from "./apiKeys"
import { verifyKey } from "./machineKey"

describeOnTargets("api keys", (getDb) => {
  it("stores only the digest and a display prefix; the list never carries the key", async () => {
    const s = await accessHarness(getDb())
    const created = await createApiKey(s.owner, {
      name: "ERP",
      permissions: ["orders:read", "orders:read", "products:read"],
      channelIds: ["chn_main"],
    })
    expect(created.key).toMatch(/^omk_live_[0-9a-f]{64}$/)
    expect(created.keyPrefix).toBe(created.key.slice(0, 12))

    const row = s.db
      .prepare("SELECT key_hash, key_prefix, permissions, channel_ids FROM api_keys")
      .get() as Record<string, string>
    expect(row.key_hash).not.toContain(created.key)
    expect(await verifyKey(created.key, row.key_hash as string)).toBe(true)
    expect(JSON.stringify(row)).not.toContain(created.key)
    expect(JSON.parse(row.permissions as string)).toEqual(["orders:read", "products:read"])
    expect(JSON.parse(row.channel_ids as string)).toEqual([s.main])

    const [item] = await listApiKeys(s.p)
    expect(item).toMatchObject({ name: "ERP", channelIds: ["chn_main"], revokedAt: null })
    expect(JSON.stringify(item)).not.toContain(created.key)
    expect(JSON.stringify(item)).not.toContain(row.key_hash)
    expect(s.count("audit_log", "action = 'apiKeys:write'")).toBe(1)

    const test = await createApiKey(s.owner, {
      name: "CI",
      permissions: ["orders:read"],
      prefix: "test",
    })
    expect(test.key).toMatch(/^omk_test_/)
    expect((await listApiKeys(s.p))[0]).toMatchObject({ publicId: test.publicId, channelIds: null })
  })

  it("refuses permissions the caller does not hold and channels outside the caller's scope", async () => {
    const s = await accessHarness(getDb())
    const manager = await s.seedAdmin("m@example.com", {
      code: "keys",
      permissions: ["apiKeys:write", "orders:read"],
      channelId: s.main,
    })
    await expect(
      createApiKey(manager.ctx, {
        name: "x",
        permissions: ["orders:write"],
        channelIds: ["chn_main"],
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(
      createApiKey(manager.ctx, {
        name: "x",
        permissions: ["orders:read"],
        channelIds: ["chn_second"],
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(
      createApiKey(manager.ctx, { name: "x", permissions: ["orders:read"] }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    await expect(
      createApiKey(s.owner, { name: "x", permissions: ["nope:read"] }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(s.count("api_keys")).toBe(0)

    const ok = await createApiKey(manager.ctx, {
      name: "x",
      permissions: ["orders:read"],
      channelIds: ["chn_main"],
    })
    expect(ok.publicId).toMatch(/^apk_/)
  })

  it("revoke sets revokedAt once and is idempotent", async () => {
    const s = await accessHarness(getDb())
    const { publicId } = await createApiKey(s.owner, { name: "x", permissions: ["orders:read"] })
    await revokeApiKey(s.owner, { publicId })
    await revokeApiKey({ ...s.owner, now: s.owner.now + 1000 }, { publicId })
    expect((await listApiKeys(s.p))[0]?.revokedAt).toBe(s.owner.now)
    expect(s.count("audit_log", "action = 'apiKeys:write'")).toBe(2)
    await expect(revokeApiKey(s.owner, { publicId: "apk_missing" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })
})
