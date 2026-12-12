import { afterEach, describe, expect, it } from "vitest"
import { channelId, twoChannels } from "./__testing__/twoChannels"
import { closeAll } from "./agent/__testing__/harness"
import { NOW } from "./products/__testing__/harness"

afterEach(closeAll)

describe("target-channel and linked-record checks for a channel-bound admin", () => {
  it("channels: settings and domains of a channel without the permission are refused", async () => {
    const { asB, asOwner } = await twoChannels()
    const settings = {
      version: 0,
      defaultCurrency: "EUR",
      currencies: ["EUR"],
      defaultLang: "en",
      langs: ["en"],
      timezone: "UTC",
    }
    expect((await asB("channels/update", { ...settings, id: "chn_main" })).status).toBe(403)
    expect((await asB("channels/update", { ...settings, id: "chn_wholesale" })).status).toBe(200)
    const domain = { id: "chn_main", domain: "taken.example.com" }
    expect((await asB("channels/domains/add", domain)).status).toBe(403)
    const own = { id: "chn_wholesale", domain: "b2b.example.com" }
    expect((await asB("channels/domains/add", own)).status).toBe(200)
    const main = (await asOwner("channels/get", { id: "chn_main" })).body
    expect(main.domains).not.toContainEqual(expect.objectContaining({ domain: domain.domain }))
  })

  it("themes: another channel's theme is refused, the own channel's is not", async () => {
    const { asB } = await twoChannels()
    expect((await asB("themes/state", { channelId: "chn_wholesale" })).status).toBe(200)
    expect((await asB("themes/state", { channelId: "chn_main" })).status).toBe(403)
    expect((await asB("themes/rollback", { channelId: "chn_main" })).status).toBe(403)
  })

  it("stock adjust: needs the permission in the variant's and the location's channels", async () => {
    const { h, asB, asOwner } = await twoChannels()
    const product = (sku: string) => ({
      translations: [{ lang: "en", name: sku, slug: sku.toLowerCase() }],
      variants: [{ sku, taxCategoryCode: "standard" }],
    })
    const variantOf = async (call: typeof asB, sku: string) => {
      const created = await call("products/create", product(sku))
      expect(created.status).toBe(200)
      const got = await call("products/get", { publicId: created.body.publicId })
      return got.body.variants[0].publicId as string
    }
    const mainVariant = await variantOf(asOwner, "M-1")
    const ownVariant = await variantOf(asB, "W-1")
    // A product created in a sub-channel also joins the default one; keep this one wholesale-only.
    h.sqlite.write
      .prepare(
        "DELETE FROM product_channels WHERE channel_id = ? AND product_id = (SELECT product_id FROM product_variants WHERE public_id = ?)",
      )
      .run(channelId(h, "chn_main"), ownVariant)
    const location = async (call: typeof asB, channelPriority?: number) =>
      (await call("stock/locations/create", { name: "Depot", channelPriority })).body
        .publicId as string
    const mainLocation = await location(asOwner, 0)
    const ownLocation = await location(asB, 0)
    const unlinked = await location(asOwner)

    const adjust = (variantPublicId: string, locationPublicId: string) =>
      asB("stock/levels/adjust", { variantPublicId, locationPublicId, delta: 1 })
    expect((await adjust(mainVariant, ownLocation)).status).toBe(404)
    expect((await adjust(ownVariant, mainLocation)).status).toBe(404)
    expect((await adjust(ownVariant, ownLocation)).status).toBe(200)
    expect((await adjust(ownVariant, unlinked)).status).toBe(200)
    const levels = await asOwner("stock/levels/get", { variantPublicId: mainVariant })
    expect(levels.body).toEqual([])
    const read = (variantPublicId: string) => asB("stock/levels/get", { variantPublicId })
    expect((await read(mainVariant)).status).toBe(404)
    expect((await read(ownVariant)).status).toBe(200)
  })

  it("media delete: needs write in every linked channel, ignoring the implicit default link", async () => {
    const { h, asB } = await twoChannels()
    const insert = (publicId: string, channels: string[]) => {
      const { lastInsertRowid } = h.sqlite.write
        .prepare(
          "INSERT INTO media (public_id, status, bucket, key, created_at, updated_at) VALUES (?, 'ready', 'public', ?, ?, ?)",
        )
        .run(publicId, `media/${publicId}`, NOW, NOW)
      for (const c of channels) {
        h.sqlite.write
          .prepare("INSERT INTO media_channels (media_id, channel_id, created_at) VALUES (?, ?, ?)")
          .run(lastInsertRowid, channelId(h, c), NOW)
      }
    }
    insert("med_default", ["chn_main"])
    insert("med_shared", ["chn_wholesale", "chn_main"])
    insert("med_own", ["chn_wholesale"])
    expect((await asB("media/delete", { id: "med_default" })).status).toBe(404)
    // the default-channel link is implicit for every upload, so it does not block the owner
    expect((await asB("media/delete", { id: "med_shared" })).status).toBe(200)
    expect((await asB("media/delete", { id: "med_own" })).status).toBe(200)
    const left = h.sqlite.write.prepare("SELECT public_id FROM media").all()
    expect(left).toEqual([{ public_id: "med_default" }])
  })
})
