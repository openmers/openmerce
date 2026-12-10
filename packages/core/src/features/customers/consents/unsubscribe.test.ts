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

    await unsubscribe(ctxOf(s), signer, token)
    await unsubscribe(ctxOf(s), signer, token)
    await unsubscribe(ctxOf(s), signer, "garbage")
    await unsubscribe(ctxOf(s), signer, await signer.sign("nobody@example.com"))

    expect(rows(s, c.id)).toEqual([
      { status: "granted", source: "checkout" },
      { status: "withdrawn", source: "unsubscribe" },
    ])
    expect(s.conn.prepare("SELECT count(*) FROM consents").pluck().get()).toBe(2)
  })
})
