import { describeOnTargets } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { enqueueStatement } from "../../outbox"
import {
  base,
  eventJob,
  handlerFor,
  NOW,
  notifyCount,
  notifyRecipients,
  one,
  run,
} from "../__testing__/notifyHarness"
import { createNotifyHandlers } from "./index"

const REVIEW = "rev_1"

function insertReview(db: Database.Database, productId: number, status = "pending"): void {
  run(
    db,
    `INSERT INTO bia_reviews_reviews (public_id, product_id, rating, body, display_name, status,
       locale, source, created_at, updated_at)
     VALUES (?, ?, 4, ?, 'Ada L.', ?, 'en', 'storefront', ?, ?)`,
    REVIEW,
    productId,
    `<b>Great</b> ${"x".repeat(300)}`,
    status,
    NOW,
    NOW,
  )
}

function insertAdmin(db: Database.Database, id: string, email: string, status = "active"): number {
  return run(
    db,
    `INSERT INTO admin_users (public_id, name, email, status, created_at, updated_at)
     VALUES (?, 'Admin', ?, ?, ?, ?)`,
    id,
    email,
    status,
    NOW,
    NOW,
  )
}

function insertRole(db: Database.Database, id: string, code: string, permission?: string): number {
  const role = run(
    db,
    `INSERT INTO roles (public_id, code, name, is_system, created_at, updated_at)
     VALUES (?, ?, ?, 1, ?, ?)`,
    id,
    code,
    code,
    NOW,
    NOW,
  )
  if (permission) {
    run(
      db,
      "INSERT INTO role_permissions (role_id, permission, created_at) VALUES (?, ?, ?)",
      role,
      permission,
      NOW,
    )
  }
  return role
}

function assign(
  db: Database.Database,
  admin: number,
  role: number,
  channelId: number | null,
): void {
  run(
    db,
    `INSERT INTO admin_role_assignments (admin_user_id, role_id, channel_id, created_at)
     VALUES (?, ?, ?, ?)`,
    admin,
    role,
    channelId,
    NOW,
  )
}

describeOnTargets("review.pending notifications", (getDb) => {
  it("e-mails moderators who cover the channel, once per admin", async () => {
    const { db, platform, s } = base(getDb)
    const productId = one<number>(
      db,
      "SELECT product_id FROM product_variants WHERE id = ?",
      s.variant,
    )
    insertReview(db, productId)
    run(
      db,
      `INSERT INTO product_translations (product_id, lang, name, slug, created_at, updated_at)
       VALUES (?, 'en', 'Linen shirt', 'linen-shirt', ?, ?)`,
      productId,
      NOW,
      NOW,
    )
    run(
      db,
      `INSERT INTO channel_domains (channel_id, domain, is_primary, created_at, updated_at)
       VALUES (?, 'shop.test', 1, ?, ?)`,
      s.channel,
      NOW,
      NOW,
    )

    const otherChannel = run(
      db,
      `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at,
         updated_at) VALUES ('chn_2', 'c2', 'USD', '["USD"]', '["en"]', ?, ?)`,
      NOW,
      NOW,
    )
    const moderator = insertRole(db, "role_mod", "Moderator", "reviews:moderate")
    const reader = insertRole(db, "role_read", "Reader", "orders:read")
    const superAdmin = insertRole(db, "role_super", "SuperAdmin")
    assign(db, insertAdmin(db, "adm_every", "every@example.com"), moderator, null)
    assign(db, insertAdmin(db, "adm_here", "here@example.com"), moderator, s.channel)
    assign(db, insertAdmin(db, "adm_else", "else@example.com"), moderator, otherChannel)
    assign(db, insertAdmin(db, "adm_read", "read@example.com"), reader, null)
    assign(db, insertAdmin(db, "adm_off", "off@example.com", "suspended"), moderator, null)
    assign(db, insertAdmin(db, "adm_super", "super@example.com"), superAdmin, s.channel)

    await platform.atomic([
      enqueueStatement(
        platform.db,
        {
          publicId: "evt_review",
          kind: "event",
          event: "review.pending",
          payload: { review: REVIEW, channel: s.channel },
        },
        NOW,
      ),
    ])
    const handlers = createNotifyHandlers()
    const job = eventJob(db, "review.pending")
    await handlerFor(handlers, "review.pending")(job, { platform, now: NOW })
    await handlerFor(handlers, "review.pending")(job, { platform, now: NOW })

    expect(notifyCount(db, "review_pending_admin")).toBe(3)
    expect(notifyRecipients(db, "review_pending_admin").sort()).toEqual([
      "every@example.com",
      "here@example.com",
      "super@example.com",
    ])
    const payload = JSON.parse(
      one<string>(db, "SELECT payload FROM outbox WHERE kind = 'notify' LIMIT 1"),
    ) as { data: { excerpt: string; link: string } }
    expect(payload.data.excerpt).not.toContain("<")
    expect(payload.data.excerpt.length).toBeLessThanOrEqual(200)
    expect(payload.data.link).toBe("https://shop.test/admin/reviews")
  })

  it("sends nothing when the review is auto-approved before the job runs", async () => {
    const { db, platform, s } = base(getDb)
    const productId = one<number>(
      db,
      "SELECT product_id FROM product_variants WHERE id = ?",
      s.variant,
    )
    insertReview(db, productId, "approved")
    const moderator = insertRole(db, "role_mod", "Moderator", "reviews:moderate")
    assign(db, insertAdmin(db, "adm", "mod@example.com"), moderator, null)
    await platform.atomic([
      enqueueStatement(
        platform.db,
        {
          publicId: "evt_review",
          kind: "event",
          event: "review.pending",
          payload: { review: REVIEW, channel: s.channel },
        },
        NOW,
      ),
    ])

    const handlers = createNotifyHandlers()
    await handlerFor(handlers, "review.pending")(eventJob(db, "review.pending"), {
      platform,
      now: NOW,
    })
    expect(notifyCount(db, "review_pending_admin")).toBe(0)
  })
})
