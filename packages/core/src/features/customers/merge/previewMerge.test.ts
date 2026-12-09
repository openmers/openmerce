import { describe, expect, it } from "vitest"
import {
  addConsent,
  addGroupMember,
  addNote,
  addTag,
  insertAddress,
  insertCart,
  insertCustomer,
  insertGroup,
  insertOrder,
  NOW,
  seedPair,
  setup,
} from "./__testing__/seed"
import { previewMerge } from "./previewMerge"

describe("previewMerge", () => {
  it("counts moved rows and reports dedupe and limit conflicts without writing", async () => {
    const s = await setup()
    const { keep, merge } = await seedPair(s)
    // keep: verified, 19 addresses, one order in the visible channel, one in another channel.
    s.conn
      .prepare("UPDATE customers SET email_verified_at = ?, first_name = 'Keep' WHERE id = ?")
      .run(NOW, keep.id)
    for (let n = 1; n <= 19; n++) insertAddress(s, keep.id, n)
    insertOrder(s, s.channelId, keep.id, 1)
    insertOrder(s, s.otherChannelId, keep.id, 2)
    // merge: 2 addresses, 3 orders (2 visible, 1 hidden), 2 carts, 2 groups, 2 tags, 1 note, 2 consents.
    insertAddress(s, merge.id, 20)
    insertAddress(s, merge.id, 21)
    insertOrder(s, s.channelId, merge.id, 3)
    insertOrder(s, s.channelId, merge.id, 4)
    insertOrder(s, s.otherChannelId, merge.id, 5)
    insertCart(s, s.channelId, merge.id, 1)
    insertCart(s, s.channelId, merge.id, 2)
    const groupVip = insertGroup(s, "vip")
    const groupWholesale = insertGroup(s, "wholesale")
    addGroupMember(s, groupVip, keep.id)
    addGroupMember(s, groupVip, merge.id)
    addGroupMember(s, groupWholesale, merge.id)
    addTag(s, keep.id, "vip")
    addTag(s, keep.id, "newsletter")
    addTag(s, merge.id, "vip")
    addTag(s, merge.id, "wholesale")
    addNote(s, merge.id, 1)
    addConsent(s, merge.id)
    addConsent(s, merge.id)

    const preview = await previewMerge(s.platform, {
      keepPublicId: keep.publicId,
      mergePublicId: merge.publicId,
      channelId: s.channelId,
    })

    expect(preview.keep).toMatchObject({
      id: keep.publicId,
      firstName: "Keep",
      state: "active",
      emailVerified: true,
    })
    expect(preview.merge.emailVerified).toBe(false)
    expect(preview.counts).toEqual({
      orders: 3,
      carts: 2,
      addresses: 2,
      groupMemberships: 2,
      tags: 2,
      notes: 1,
      consents: 2,
      channelLinks: 2,
    })
    expect(preview.conflicts).toEqual({
      duplicateTags: ["vip"],
      duplicateGroupMemberships: 1,
      addressesAfterMerge: 21,
      addressLimitExceeded: true,
      emailVerifiedDiffers: true,
      hiddenChannelOrders: 2,
    })
    expect(preview.canMerge).toBe(false)
    expect(preview.blockers).toEqual(["ADDRESS_LIMIT_EXCEEDED"])

    // Nothing was written: the merge source still owns every row and is not anonymized.
    const mergeTagCount = s.conn
      .prepare("SELECT count(*) FROM customer_tags WHERE customer_id = ?")
      .pluck()
      .get(merge.id) as number
    expect(mergeTagCount).toBe(2)
    const state = s.conn.prepare("SELECT state FROM customers WHERE id = ?").pluck().get(merge.id)
    expect(state).toBe("active")
  })

  it("allows the merge when no blocker is present", async () => {
    const s = await setup()
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId], verified: true })
    const merge = insertCustomer(s.conn, { channelIds: [s.channelId], verified: true })
    addTag(s, keep.id, "vip")
    addTag(s, merge.id, "new")

    const preview = await previewMerge(s.platform, {
      keepPublicId: keep.publicId,
      mergePublicId: merge.publicId,
      channelId: s.channelId,
    })

    expect(preview.canMerge).toBe(true)
    expect(preview.blockers).toEqual([])
    expect(preview.conflicts).toMatchObject({
      duplicateTags: [],
      addressLimitExceeded: false,
      emailVerifiedDiffers: false,
      hiddenChannelOrders: 0,
    })
  })

  it("hides customers outside the acting channel with NOT_FOUND", async () => {
    const s = await setup()
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const elsewhere = insertCustomer(s.conn, { channelIds: [s.otherChannelId] })

    await expect(
      previewMerge(s.platform, {
        keepPublicId: keep.publicId,
        mergePublicId: elsewhere.publicId,
        channelId: s.channelId,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("rejects the same customer twice", async () => {
    const s = await setup()
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })

    await expect(
      previewMerge(s.platform, {
        keepPublicId: keep.publicId,
        mergePublicId: keep.publicId,
        channelId: s.channelId,
      }),
    ).rejects.toMatchObject({ code: "SAME_CUSTOMER" })
  })

  it("refuses an anonymized or already merged customer", async () => {
    const s = await setup()
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const anonymized = insertCustomer(s.conn, {
      channelIds: [s.channelId],
      state: "anonymized",
    })
    const merged = insertCustomer(s.conn, { channelIds: [s.channelId], mergedInto: keep.id })

    await expect(
      previewMerge(s.platform, {
        keepPublicId: keep.publicId,
        mergePublicId: anonymized.publicId,
        channelId: s.channelId,
      }),
    ).rejects.toMatchObject({ code: "CUSTOMER_ANONYMIZED" })
    await expect(
      previewMerge(s.platform, {
        keepPublicId: keep.publicId,
        mergePublicId: merged.publicId,
        channelId: s.channelId,
      }),
    ).rejects.toMatchObject({ code: "CUSTOMER_MERGED" })
  })
})
