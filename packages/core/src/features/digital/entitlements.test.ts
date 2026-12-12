import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { NOW, seed } from "../fulfillment/__testing__/seed"
import {
  claimDownload,
  DigitalError,
  ENTITLEMENT_DOWNLOAD_LIMIT,
  ENTITLEMENT_TTL_MS,
  ensureEntitlements,
  listDownloads,
  listOrderEntitlements,
} from "./entitlements"

function setup(db: Database.Database) {
  const s = seed(db)
  s.run("UPDATE order_lines SET fulfillment_type = 'digital'")
  const media = (key: string) =>
    s.run(
      `INSERT INTO media (public_id, status, bucket, key, created_at, updated_at)
       VALUES (?, 'ready', 'private', ?, ?, ?)`,
      `med_${key}`,
      key,
      NOW,
      NOW,
    )
  const asset = (mediaId: number, version: number) =>
    s.run(
      `INSERT INTO digital_assets (variant_id, media_id, version, label, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      s.variant,
      mediaId,
      version,
      `v${version}`,
      NOW,
    )
  asset(media("private/files/v1.pdf"), 1)
  asset(media("private/files/v2.pdf"), 2)
  const platform = sqlitePlatform(db)
  const one = (query: string, ...args: unknown[]) =>
    db
      .prepare(query)
      .pluck()
      .get(...args)
  const orderPublicId = String(one("SELECT public_id FROM orders WHERE id = ?", s.order))
  const ref = { orderPublicId, channelId: s.channel }
  const customerId = Number(one("SELECT customer_id FROM orders WHERE id = ?", s.order))
  const at = (now: number) => ({ platform, now })
  return { s, ref, one, at, owner: { channelId: s.channel, customerId } }
}

const code = (e: unknown) => (e instanceof DigitalError ? e.code : e)

describeOnTargets("digital entitlements", (getDb) => {
  it("grants one entitlement per paid digital line, for the newest asset version", async () => {
    const { ref, one, at } = setup(getDb())
    expect(await ensureEntitlements(at(NOW), ref)).toBe(1)
    expect(await ensureEntitlements(at(NOW), ref)).toBe(0)
    expect(one("SELECT count(*) FROM digital_entitlements")).toBe(1)
    const list = await listDownloads(at(NOW), ref)
    expect(list).toEqual([
      {
        publicId: expect.stringMatching(/^ent_/),
        label: "v2",
        remaining: ENTITLEMENT_DOWNLOAD_LIMIT,
        expiresAt: NOW + ENTITLEMENT_TTL_MS,
      },
    ])
    expect(one("SELECT count(*) FROM digital_entitlements")).toBe(1)
    expect(one("SELECT k.key FROM digital_entitlements e JOIN media k ON k.id = e.media_id")).toBe(
      "private/files/v2.pdf",
    )
  })

  it("an unpaid or cancelled order grants nothing", async () => {
    const { s, ref, one, at } = setup(getDb())
    s.run("UPDATE orders SET payment_status = 'awaiting' WHERE id = ?", s.order)
    expect(await ensureEntitlements(at(NOW), ref)).toBe(0)
    s.run("UPDATE orders SET payment_status = 'paid', state = 'cancelled' WHERE id = ?", s.order)
    expect(await ensureEntitlements(at(NOW), ref)).toBe(0)
    expect(one("SELECT count(*) FROM digital_entitlements")).toBe(0)
  })

  it("stops at the download limit", async () => {
    const { ref, at, owner, one } = setup(getDb())
    const [item] = await listDownloads(at(NOW), ref)
    const id = item?.publicId ?? ""
    for (let i = 0; i < ENTITLEMENT_DOWNLOAD_LIMIT; i += 1) {
      const { url } = await claimDownload(at(NOW), id, owner)
      expect(url).toContain("private/files/v2.pdf")
    }
    await expect(claimDownload(at(NOW), id, owner).catch(code)).resolves.toBe(
      "DOWNLOAD_UNAVAILABLE",
    )
    expect(one("SELECT downloads FROM digital_entitlements")).toBe(ENTITLEMENT_DOWNLOAD_LIMIT)
    expect((await listDownloads(at(NOW), ref))[0]?.remaining).toBe(0)
  })

  it("keeps the download allowance when signing the link fails", async () => {
    const { ref, at, owner, one } = setup(getDb())
    const [item] = await listDownloads(at(NOW), ref)
    const base = at(NOW)
    const storage = {
      ...base.platform.storage,
      signedUrl: () => Promise.reject(new Error("storage down")),
    }
    await expect(
      claimDownload(
        { ...base, platform: { ...base.platform, storage } },
        item?.publicId ?? "",
        owner,
      ),
    ).rejects.toThrow("storage down")
    expect(one("SELECT downloads FROM digital_entitlements")).toBe(0)
  })

  it("refuses an expired or revoked entitlement", async () => {
    const { s, ref, at, owner } = setup(getDb())
    const [item] = await listDownloads(at(NOW), ref)
    const id = item?.publicId ?? ""
    await expect(claimDownload(at(NOW + ENTITLEMENT_TTL_MS), id, owner).catch(code)).resolves.toBe(
      "DOWNLOAD_UNAVAILABLE",
    )
    s.run("UPDATE digital_entitlements SET revoked_at = ?", NOW)
    await expect(claimDownload(at(NOW), id, owner).catch(code)).resolves.toBe(
      "DOWNLOAD_UNAVAILABLE",
    )
    expect(await listDownloads(at(NOW), ref)).toEqual([])
  })

  it("lists entitlements read-only, without granting missing ones", async () => {
    const { ref, one, at } = setup(getDb())
    expect(await listOrderEntitlements(at(NOW), ref)).toEqual([])
    expect(one("SELECT count(*) FROM digital_entitlements")).toBe(0)
    await listDownloads(at(NOW), ref)
    const [row] = await listOrderEntitlements(at(NOW), ref)
    expect(row).toMatchObject({
      publicId: expect.stringMatching(/^ent_/),
      label: "v2",
      downloads: 0,
      downloadLimit: ENTITLEMENT_DOWNLOAD_LIMIT,
      remaining: ENTITLEMENT_DOWNLOAD_LIMIT,
      expiresAt: NOW + ENTITLEMENT_TTL_MS,
      revokedAt: null,
    })
  })

  it("includes revoked entitlements with their revoked time", async () => {
    const { s, ref, at } = setup(getDb())
    await listDownloads(at(NOW), ref)
    s.run("UPDATE digital_entitlements SET revoked_at = ?", NOW)
    const [row] = await listOrderEntitlements(at(NOW), ref)
    expect(row?.revokedAt).toBe(NOW)
  })

  it("another owner sees NOT_FOUND", async () => {
    const { s, ref, at, owner } = setup(getDb())
    const [item] = await listDownloads(at(NOW), ref)
    const id = item?.publicId ?? ""
    await expect(
      claimDownload(at(NOW), id, { ...owner, customerId: owner.customerId + 1 }).catch(code),
    ).resolves.toBe("NOT_FOUND")
    await expect(
      claimDownload(at(NOW), id, { channelId: s.channel, orderPublicId: "ord_other" }).catch(code),
    ).resolves.toBe("NOT_FOUND")
    await expect(
      claimDownload(at(NOW), id, { channelId: s.channel, orderPublicId: ref.orderPublicId }),
    ).resolves.toMatchObject({ url: expect.any(String) })
  })
})
