import { describe, expect, it } from "vitest"
import { deliveredOrder, NOW, reviewSetup } from "./__testing__/seed"
import { createReview, plain } from "./reviews"

describe("plain", () => {
  it.each([
    ["<b>Nice</b> fit", "Nice fit"],
    ["<<b>script>x<</b>/script>", "x"],
    // Leftover `>` is plain text; no tag survives.
    ["<scr<b>ipt>alert(1)</scr</b>ipt>", "ipt>alert(1)ipt>"],
    ["ok <img src=x onerror=alert(1)", "ok"],
    ["ok <img src=x onerror=alert(1)//", "ok"],
    ["<!-- note -->hi", "hi"],
    ["5 < 6 and 7 > 3", "5 < 6 and 7 > 3"],
    ["a <3 b", "a <3 b"],
    ["  spaced  ", "spaced"],
  ])("%s", (input, expected) => {
    expect(plain(input)).toBe(expected)
  })
})

describe("verified purchase", () => {
  it("ignores a delivered order from another channel", async () => {
    const s = await reviewSetup()
    const c = s.customer()
    deliveredOrder(s, c.id, s.product.id)
    s.conn
      .prepare("UPDATE orders SET channel_id = ? WHERE customer_id = ?")
      .run(s.otherChannelId, c.id)
    const created = await createReview(
      s.platform,
      { customerId: c.id, channelId: s.channelId },
      { productId: s.product.publicId, rating: 5, body: "Arrived fine", locale: "en" },
      NOW,
    )
    expect(created.verifiedPurchase).toBe(false)
    expect(s.conn.prepare("SELECT order_line_id FROM bia_reviews_reviews").pluck().get()).toBeNull()
  })
})
