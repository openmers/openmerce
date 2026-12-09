import { describe, expect, it } from "vitest"
import { addTag, insertAddress, insertCustomer, insertOrder, setup } from "./__testing__/seed"
import { mergeCustomers } from "./mergeCustomers"

describe("mergeCustomers guards", () => {
  it("refuses when the address limit would be exceeded and moves nothing", async () => {
    const s = await setup()
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const merge = insertCustomer(s.conn, { channelIds: [s.channelId] })
    for (let n = 1; n <= 20; n++) insertAddress(s, keep.id, n)
    insertAddress(s, merge.id, 21)

    await expect(
      mergeCustomers(s.platform, {
        keepPublicId: keep.publicId,
        mergePublicId: merge.publicId,
        channelId: s.channelId,
      }),
    ).rejects.toMatchObject({ code: "LIMIT_EXCEEDED", message: "ADDRESS_LIMIT_EXCEEDED" })
    const mergedInto = s.conn
      .prepare("SELECT merged_into FROM customers WHERE id = ?")
      .pluck()
      .get(merge.id)
    expect(mergedInto).toBeNull()
  })

  it("rejects anonymized, already merged and out-of-channel customers", async () => {
    const s = await setup()
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const anonymized = insertCustomer(s.conn, { channelIds: [s.channelId], state: "anonymized" })
    const merged = insertCustomer(s.conn, { channelIds: [s.channelId], mergedInto: keep.id })
    const hidden = insertCustomer(s.conn, { channelIds: [s.otherChannelId] })
    const run = (mergePublicId: string) =>
      mergeCustomers(s.platform, {
        keepPublicId: keep.publicId,
        mergePublicId,
        channelId: s.channelId,
      })

    await expect(run(anonymized.publicId)).rejects.toMatchObject({ code: "CUSTOMER_ANONYMIZED" })
    await expect(run(merged.publicId)).rejects.toMatchObject({ code: "CUSTOMER_MERGED" })
    await expect(run(hidden.publicId)).rejects.toMatchObject({ code: "NOT_FOUND" })
    await expect(run(keep.publicId)).rejects.toMatchObject({ code: "SAME_CUSTOMER" })
  })

  it("answers a rerun with CUSTOMER_MERGED and does not move twice", async () => {
    const s = await setup()
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const merge = insertCustomer(s.conn, { channelIds: [s.channelId] })
    insertOrder(s, s.channelId, merge.id, 1)
    const input = {
      keepPublicId: keep.publicId,
      mergePublicId: merge.publicId,
      channelId: s.channelId,
    }

    await mergeCustomers(s.platform, input)
    await expect(mergeCustomers(s.platform, input)).rejects.toMatchObject({
      code: "CUSTOMER_MERGED",
    })
    const audits = s.conn
      .prepare("SELECT count(*) FROM audit_log WHERE action = 'customers:merge'")
      .pluck()
      .get()
    expect(audits).toBe(1)
  })

  it("is all-or-nothing when a statement in the batch fails", async () => {
    const s = await setup()
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const merge = insertCustomer(s.conn, { channelIds: [s.channelId] })
    insertOrder(s, s.channelId, merge.id, 1)
    addTag(s, merge.id, "vip")
    // Force the final source update to fail after every move already ran inside the batch.
    s.conn.exec(`CREATE TRIGGER merge_boom BEFORE UPDATE OF merged_into ON customers
      BEGIN SELECT RAISE(ABORT, 'boom'); END`)

    await expect(
      mergeCustomers(s.platform, {
        keepPublicId: keep.publicId,
        mergePublicId: merge.publicId,
        channelId: s.channelId,
      }),
    ).rejects.toThrow("boom")
    const owner = s.conn
      .prepare("SELECT customer_id FROM orders WHERE public_id = 'ord_merge1'")
      .pluck()
      .get()
    expect(owner).toBe(merge.id)
    const tagOwner = s.conn.prepare("SELECT customer_id FROM customer_tags").pluck().all()
    expect(tagOwner).toEqual([merge.id])
  })

  it("loses cleanly to a concurrent change of the source row", async () => {
    const s = await setup()
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const merge = insertCustomer(s.conn, { channelIds: [s.channelId] })
    insertOrder(s, s.channelId, merge.id, 1)
    // Another write lands between the validation read and the batch.
    const racing = {
      ...s.platform,
      atomic: async (stmts: Parameters<typeof s.platform.atomic>[0]) => {
        s.conn.prepare("UPDATE customers SET version = version + 1 WHERE id = ?").run(merge.id)
        return s.platform.atomic(stmts)
      },
    }

    await expect(
      mergeCustomers(racing, {
        keepPublicId: keep.publicId,
        mergePublicId: merge.publicId,
        channelId: s.channelId,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" })
    const owner = s.conn
      .prepare("SELECT customer_id FROM orders WHERE public_id = 'ord_merge1'")
      .pluck()
      .get()
    expect(owner).toBe(merge.id)
  })
})
