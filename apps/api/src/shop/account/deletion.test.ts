import { afterEach, describe, expect, it } from "vitest"
import { commerceHarness, signedIn } from "../checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

describe("shop account deletion request", () => {
  it("stamps and clears the session customer's own request, idempotently", async () => {
    const h = await commerceHarness(closers)
    expect((await h.client().call("shop/account/requestDeletion")).status).toBe(401)
    const c = await signedIn(h, "del@example.com")
    const requestedAt = () =>
      h.one<number | null>(
        "SELECT deletion_requested_at FROM customers WHERE email_normalized = 'del@example.com'",
      )

    expect((await c.call("shop/account/me")).json.deletionRequestedAt).toBeNull()

    const first = await c.call("shop/account/requestDeletion")
    expect(first.status).toBe(200)
    expect(first.json).toEqual({ ok: true })
    const stamped = requestedAt()
    expect(stamped).not.toBeNull()
    expect((await c.call("shop/account/me")).json.deletionRequestedAt).toBe(stamped)
    expect((await c.call("shop/account/requestDeletion")).json).toEqual({ ok: true })
    expect(requestedAt()).toBe(stamped)
    expect(
      h.one<string>("SELECT state FROM customers WHERE email_normalized = 'del@example.com'"),
    ).toBe("active")

    expect((await c.call("shop/account/cancelDeletion")).json).toEqual({ ok: true })
    expect((await c.call("shop/account/cancelDeletion")).json).toEqual({ ok: true })
    expect(requestedAt()).toBeNull()
    expect((await c.call("shop/account/me")).json.deletionRequestedAt).toBeNull()
  })
})
