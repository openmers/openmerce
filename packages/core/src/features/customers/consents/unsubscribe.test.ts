import { seedProducts } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { insertCustomer, NOW, type Setup, setup } from "../merge/__testing__/seed"
import { recordConsent } from "./recordConsent"
import {
  createUnsubscribeSigner,
  marketingUnsubscribe,
  unsubscribe,
  unsubscribeLink,
} from "./unsubscribe"

const SECRET = "test-auth-secret-0123456789abcdef0123"
const ctxOf = (s: Setup) => ({ platform: s.platform, now: NOW, requestId: "req-1" })

const rows = (s: Setup, customerId: number) =>
  s.conn
    .prepare("SELECT status, source FROM consents WHERE customer_id = ? ORDER BY id")
    .all(customerId)

describe("unsubscribe token", () => {
  it("round-trips the normalized address and rejects tampering or another secret", async () => {
    const signer = createUnsubscribeSigner(SECRET)
    const token = await signer.sign(" Ada@Example.com ")
    expect(await signer.verify(token)).toBe("ada@example.com")

    const [payload, sig] = token.split(".") as [string, string]
    const forged = btoa("marketing\nother@example.com").replace(/=+$/, "")
    expect(await signer.verify(`${forged}.${sig}`)).toBeNull()
    expect(await signer.verify(`${payload}.${sig.slice(0, -2)}xx`)).toBeNull()
    expect(await signer.verify(`${payload}`)).toBeNull()
    expect(await signer.verify("%%%.***")).toBeNull()
    expect(await createUnsubscribeSigner("another-secret").verify(token)).toBeNull()
  })

  it("builds a link carrying the token", async () => {
    const signer = createUnsubscribeSigner(SECRET)
    const link = new URL(await unsubscribeLink(signer, "https://shop.test", "ada@example.com"))
    expect(link.origin + link.pathname).toBe("https://shop.test/unsubscribe")
    expect(await signer.verify(link.searchParams.get("token") ?? "")).toBe("ada@example.com")
  })

  it("returns the footer link and its List-Unsubscribe header", async () => {
    const signer = createUnsubscribeSigner(SECRET)
    const mail = await marketingUnsubscribe(signer, "https://shop.test", "ada@example.com")
    const link = new URL(mail.link)
    expect(link.origin + link.pathname).toBe("https://shop.test/unsubscribe")
    expect(await signer.verify(link.searchParams.get("token") ?? "")).toBe("ada@example.com")
    expect(mail.headers).toEqual({ "List-Unsubscribe": `<${mail.link}>` })
  })

  it("rejects an invalid address before building the footer", async () => {
    const signer = createUnsubscribeSigner(SECRET)
    await expect(
      marketingUnsubscribe(signer, "https://shop.test", "not-an-address"),
    ).rejects.toThrow("invalid email")
  })
})

describe("unsubscribe", () => {
  it("records one unsubscribe withdrawal and ignores repeats, bad tokens and unknown addresses", async () => {
    const s = await setup()
    const signer = createUnsubscribeSigner(SECRET)
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })
    await recordConsent(ctxOf(s), { customerId: c.id, granted: true, source: "checkout" })
    const token = await signer.sign(`${c.publicId}@example.com`)

    await unsubscribe(ctxOf(s), signer, token, s.channelId)
    await unsubscribe(ctxOf(s), signer, token, s.channelId)
    await unsubscribe(ctxOf(s), signer, "garbage", s.channelId)
    await unsubscribe(ctxOf(s), signer, await signer.sign("nobody@example.com"), s.channelId)

    expect(rows(s, c.id)).toEqual([
      { status: "granted", source: "checkout" },
      { status: "withdrawn", source: "unsubscribe" },
    ])
    expect(s.conn.prepare("SELECT count(*) FROM consents").pluck().get()).toBe(2)
  })

  it("deletes the address's back-in-stock subscriptions in the channel without a customer", async () => {
    const s = await setup()
    const signer = createUnsubscribeSigner(SECRET)
    seedProducts(s.conn, { channelId: s.channelId, count: 2 })
    const other = s.conn
      .prepare(
        `INSERT INTO channels (public_id, code, default_currency, currencies, langs, created_at, updated_at)
         VALUES ('ch_unsub2', 'unsub-second', 'USD', '["USD"]', '["en"]', 0, 0) RETURNING id`,
      )
      .pluck()
      .get()
    const add = s.conn.prepare(
      `INSERT INTO bia_back_in_stock_subscriptions (channel_id, variant_id, email, locale, created_at, notified_at)
       SELECT ?, id, ?, 'en', 0, ? FROM product_variants`,
    )
    add.run(s.channelId, "guest@example.com", null)
    add.run(other, "guest@example.com", 1)
    add.run(s.channelId, "keep@example.com", null)
    const subs = () =>
      s.conn
        .prepare(
          "SELECT channel_id AS channel, email, count(*) AS n FROM bia_back_in_stock_subscriptions GROUP BY 1, 2 ORDER BY 1, 2",
        )
        .all()
    const before = subs()

    // Unknown address and bad token: nothing changes and nothing throws.
    await unsubscribe(ctxOf(s), signer, await signer.sign("nobody@example.com"), s.channelId)
    await unsubscribe(ctxOf(s), signer, "garbage", s.channelId)
    expect(subs()).toEqual(before)

    const token = await signer.sign("Guest@Example.com")
    await unsubscribe(ctxOf(s), signer, token, s.channelId)
    await unsubscribe(ctxOf(s), signer, token, s.channelId)
    expect(subs()).toEqual([
      { channel: s.channelId, email: "keep@example.com", n: 2 },
      { channel: other, email: "guest@example.com", n: 2 },
    ])
    expect(s.conn.prepare("SELECT count(*) FROM consents").pluck().get()).toBe(0)
  })
})
