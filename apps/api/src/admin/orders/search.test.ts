import { listOrdersQuery } from "@openmers/core"
import { assertNoFullScan, createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { admin, commerceHarness, guestPurchase, NOW } from "../../shop/checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

type Summary = { id: string; number: string }

describe("admin order search", () => {
  it("matches the order number prefix, and the customer e-mail only with customers:read_pii", async () => {
    const h = await commerceHarness(closers)
    const first = (await guestPurchase(h, 1, "Alice.Smith@example.com")).order
    const second = (await guestPurchase(h, 1, "bob@example.com")).order
    const owner = await admin(h)
    const ids = async (c: typeof owner, q: string) => {
      const r = await c.call("admin/orders/list", { q })
      expect(r.status).toBe(200)
      return r.json.items.map((o: Summary) => o.id).sort()
    }
    const all = (await owner.call("admin/orders/list", {})).json.items as Summary[]
    const number = all.find((o) => o.id === second.id)?.number ?? ""

    expect(await ids(owner, number)).toEqual([second.id])
    expect(await ids(owner, "alice.SMITH")).toEqual([first.id])
    expect(await ids(owner, "example.com")).toEqual([first.id, second.id].sort())
    // LIKE wildcards are literals.
    expect(await ids(owner, "%")).toEqual([])
    expect(await ids(owner, "_")).toEqual([])
    expect((await owner.call("admin/orders/list", { q: "x".repeat(101) })).status).toBe(400)
    expect((await owner.call("admin/orders/list", { from: 2, to: 1 })).status).toBe(400)

    await createAdminUser(h.sqlite.write, {
      email: "no-pii@example.com",
      password: "no-pii-password-123",
      role: { code: "orders_only", permissions: ["orders:read"] },
      now: NOW,
    })
    const limited = h.client()
    const login = await limited.call("admin/auth/login", {
      email: "no-pii@example.com",
      password: "no-pii-password-123",
    })
    expect(login.status).toBe(200)
    expect(await ids(limited, "alice")).toEqual([])
    expect(await ids(limited, number)).toEqual([second.id])
  })

  it("search keeps walking the channel index (no full scan)", async () => {
    const h = await commerceHarness(closers)
    for (const searchEmail of [false, true]) {
      assertNoFullScan(h.sqlite.write, listOrdersQuery({ channelId: 1, q: "a_b", searchEmail }))
    }
    assertNoFullScan(h.sqlite.write, listOrdersQuery({ channelId: 1, from: 1, to: 2 }))
  })
})
