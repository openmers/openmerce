import { describe, expect, it } from "vitest"
import { NOW, reviewSetup } from "./__testing__/seed"
import { listReviews, moderateReview } from "./moderation"
import { listProductReviews } from "./read"
import { replyToReview } from "./reply"
import { createReview, REVIEW_LIMITS } from "./reviews"

const system = { type: "system" } as const

async function oneReview() {
  const s = await reviewSetup()
  const c = s.customer()
  const { id } = await createReview(
    s.platform,
    { customerId: c.id, channelId: s.channelId },
    { productId: s.product.publicId, rating: 5, body: "Great", locale: "en" },
    NOW,
  )
  const row = () =>
    s.conn
      .prepare("SELECT reply_body, replied_at, reply_admin_id FROM bia_reviews_reviews")
      .get() as Record<string, unknown>
  const audits = () =>
    s.conn.prepare("SELECT count(*) FROM audit_log WHERE action = 'reviews:reply'").pluck().get()
  return { s, id, row, audits }
}

describe("replyToReview", () => {
  it("sets, edits and clears one plain-text reply with an audit row per change", async () => {
    const { s, id, row, audits } = await oneReview()
    const adminId = Number(
      s.conn
        .prepare(
          `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
           VALUES ('adm_0000000001', 'Ann', 'ann@example.com', 'active', 0, 0)`,
        )
        .run().lastInsertRowid,
    )
    const admin = { type: "admin", id: adminId } as const

    const set = await replyToReview(s.platform, {
      reviewId: id,
      body: "<b>Thank</b> you",
      actor: admin,
      now: NOW,
    })
    expect(set).toEqual({ id, reply: { body: "Thank you", repliedAt: NOW }, changed: true })
    expect(row()).toEqual({ reply_body: "Thank you", replied_at: NOW, reply_admin_id: adminId })

    const same = await replyToReview(s.platform, {
      reviewId: id,
      body: " Thank you ",
      actor: admin,
      now: NOW + 5,
    })
    expect(same.changed).toBe(false)

    await replyToReview(s.platform, { reviewId: id, body: "Edited", actor: system, now: NOW + 1 })
    expect(row()).toEqual({ reply_body: "Edited", replied_at: NOW + 1, reply_admin_id: null })

    const cleared = await replyToReview(s.platform, {
      reviewId: id,
      body: "<p> </p>",
      actor: admin,
      now: NOW + 2,
    })
    expect(cleared).toEqual({ id, reply: null, changed: true })
    expect(row()).toEqual({ reply_body: null, replied_at: null, reply_admin_id: null })
    expect(audits()).toBe(3)
  })

  it("rejects a missing review and an over-long reply", async () => {
    const { s, id, audits } = await oneReview()
    await expect(
      replyToReview(s.platform, { reviewId: "rev_missing", body: "Hi", actor: system, now: NOW }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
    await expect(
      replyToReview(s.platform, {
        reviewId: id,
        body: "x".repeat(REVIEW_LIMITS.reply + 1),
        actor: system,
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(audits()).toBe(0)
  })

  it("is listed for admins in any status and publicly only once approved", async () => {
    const { s, id } = await oneReview()
    const ref = { channelId: s.channelId, productId: s.product.publicId }
    await replyToReview(s.platform, { reviewId: id, body: "Thanks", actor: system, now: NOW })
    const reply = { body: "Thanks", repliedAt: NOW }

    expect((await listReviews(s.platform, { channelId: s.channelId })).items[0]?.reply).toEqual(
      reply,
    )
    expect((await listProductReviews(s.platform, ref)).items).toEqual([])
    await moderateReview(s.platform, { reviewId: id, status: "approved", actor: system, now: NOW })
    expect((await listProductReviews(s.platform, ref)).items[0]?.reply).toEqual(reply)
  })
})
