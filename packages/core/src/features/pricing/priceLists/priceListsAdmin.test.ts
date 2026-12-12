import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import type { CatalogCtx } from "../../catalog"
import { createDefaultChannel, loadChannels } from "../../channels"
import { createPriceList } from "./createPriceList"
import { deletePriceList } from "./deletePriceList"
import { updatePriceList } from "./updatePriceList"

const NOW = Date.UTC(2026, 11, 12, 12)

describeOnTargets("updatePriceList / deletePriceList", (getDb) => {
  const setup = async () => {
    const p = sqlitePlatform(getDb())
    await createDefaultChannel(p, { publicId: "chn_main", code: "main", domain: "shop.test" }, NOW)
    const channel = (await loadChannels(p))[0]
    if (!channel) throw new Error("no channel")
    const ctx: CatalogCtx = {
      platform: p,
      channel,
      actor: { type: "admin", id: 1, permissions: new Set(["prices:write"]) },
      now: NOW,
      requestId: "req_pl",
      lang: "en",
    }
    const { publicId } = await createPriceList(ctx, {
      name: "Sale",
      currency: "USD",
      type: "sale",
      priority: 1,
      includesTax: true,
    })
    return { ctx, publicId }
  }
  const auditCount = (publicId: string) =>
    getDb()
      .prepare(
        "SELECT count(*) FROM audit_log WHERE entity_public_id = ? AND action = 'prices:write'",
      )
      .pluck()
      .get(publicId)

  it("rejects an empty name, a bad priority, an empty patch and start >= end", async () => {
    const { ctx, publicId } = await setup()
    const before = auditCount(publicId)
    const bad = (patch: Parameters<typeof updatePriceList>[1]["patch"]) =>
      expect(updatePriceList(ctx, { publicId, patch })).rejects.toMatchObject({
        code: "INVALID_INPUT",
      })
    await bad({ name: "   " })
    await bad({ priority: 1.5 })
    await bad({ priority: Number.NaN })
    await bad({})
    await bad({ startsAt: NOW, endsAt: NOW })
    await bad({ startsAt: NOW + 1, endsAt: NOW })
    expect(auditCount(publicId)).toBe(before)
  })

  it("rejects a single date that breaks the stored window", async () => {
    const { ctx, publicId } = await setup()
    await updatePriceList(ctx, { publicId, patch: { startsAt: NOW, endsAt: NOW + 1000 } })
    await expect(
      updatePriceList(ctx, { publicId, patch: { endsAt: NOW - 1 } }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    const row = getDb()
      .prepare("SELECT starts_at, ends_at FROM price_lists WHERE public_id = ?")
      .get(publicId)
    expect(row).toEqual({ starts_at: NOW, ends_at: NOW + 1000 })
  })

  it("writes a trimmed name and an audit row", async () => {
    const { ctx, publicId } = await setup()
    const before = Number(auditCount(publicId))
    await updatePriceList(ctx, { publicId, patch: { name: "  Winter  ", priority: 3 } })
    const row = getDb()
      .prepare("SELECT name, priority FROM price_lists WHERE public_id = ?")
      .get(publicId)
    expect(row).toEqual({ name: "Winter", priority: 3 })
    expect(auditCount(publicId)).toBe(before + 1)
  })

  it("refuses to delete a base list and deletes a non-base one", async () => {
    const { ctx, publicId } = await setup()
    const { publicId: base } = await createPriceList(ctx, {
      name: "Base",
      currency: "USD",
      type: "base",
      includesTax: true,
    })
    await expect(deletePriceList(ctx, { publicId: base })).rejects.toMatchObject({
      code: "CONFLICT",
    })
    await expect(deletePriceList(ctx, { publicId: "pl_missing" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
    await deletePriceList(ctx, { publicId })
    const left = getDb()
      .prepare("SELECT public_id FROM price_lists WHERE public_id IN (?, ?)")
      .pluck()
      .all(base, publicId)
    expect(left).toEqual([base])
  })
})
