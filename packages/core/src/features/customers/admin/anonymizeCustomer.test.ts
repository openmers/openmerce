import { describe, expect, it } from "vitest"
import { insertCustomer, NOW, setup } from "../merge/__testing__/seed"
import { anonymizeCustomer } from "./anonymizeCustomer"

type S = Awaited<ReturnType<typeof setup>>

let seq = 0
const job = (s: S, status: string, payload: object) =>
  s.conn
    .prepare(
      `INSERT INTO outbox (public_id, kind, event, payload, status, priority, next_attempt_at, created_at, updated_at)
       VALUES (?, 'notify', 'notify.send', ?, ?, 0, ?, ?, ?)`,
    )
    .run(`evt_anon${++seq}`, JSON.stringify(payload), status, NOW, NOW, NOW)

const payloads = (s: S) =>
  (
    s.conn.prepare("SELECT status, payload FROM outbox ORDER BY id").all() as {
      status: string
      payload: string
    }[]
  ).map((r) => ({ status: r.status, payload: JSON.parse(r.payload) }))

describe("anonymizeCustomer outbox erasure", () => {
  it("drops only jobs carrying the exact address, not ones that merely contain it", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })
    s.conn.prepare("UPDATE customers SET email = 'an@x.com', phone = '555' WHERE id = ?").run(c.id)
    job(s, "pending", { recipient: "an@x.com" })
    job(s, "pending", { recipient: "joan@x.com", data: { phone: "+15551234" } })
    job(s, "failed", { data: { email: "an@x.com" } })
    job(s, "sent", { recipient: "joan@x.com" })
    job(s, "dead", { data: { phone: "555" } })

    await anonymizeCustomer(s.platform, {
      customerPublicId: c.publicId,
      channelId: s.channelId,
      now: NOW,
    })

    expect(payloads(s)).toEqual([
      { status: "pending", payload: { recipient: "joan@x.com", data: { phone: "+15551234" } } },
      { status: "sent", payload: { recipient: "joan@x.com" } },
      { status: "dead", payload: {} },
    ])
  })

  it("treats `_` in the account email literally when dropping verifications", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const userId = s.conn
      .prepare(
        "INSERT INTO users (name, email, created_at, updated_at) VALUES ('U', 'a_b@x.com', ?, ?)",
      )
      .run(NOW, NOW).lastInsertRowid
    s.conn.prepare("UPDATE customers SET user_id = ? WHERE id = ?").run(userId, c.id)
    const verify = s.conn.prepare(
      "INSERT INTO auth_verifications (identifier, value, expires_at, created_at, updated_at) VALUES (?, 'v', ?, ?, ?)",
    )
    verify.run("reset:a_b@x.com", NOW, NOW, NOW)
    verify.run("reset:aXb@x.com", NOW, NOW, NOW)

    await anonymizeCustomer(s.platform, {
      customerPublicId: c.publicId,
      channelId: s.channelId,
      now: NOW,
    })

    expect(s.conn.prepare("SELECT identifier FROM auth_verifications").pluck().all()).toEqual([
      "reset:aXb@x.com",
    ])
  })
})
