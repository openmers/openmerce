import { describe, expect, it } from "vitest"
import { formatReviewDate, toItem } from "./reviewsModel"

const MS = Date.UTC(2026, 0, 2, 23, 30)

describe("formatReviewDate", () => {
  it("formats in the page language and in UTC", () => {
    expect(formatReviewDate(MS, "en-US")).toBe("Jan 2, 2026")
    expect(formatReviewDate(MS, "de-DE")).toBe("02.01.2026")
  })

  it("falls back to en-US for an invalid locale", () => {
    expect(formatReviewDate(MS, "not a locale!")).toBe("Jan 2, 2026")
  })
})

describe("toItem", () => {
  const review = {
    id: "rev_1",
    rating: 4,
    title: "Nice",
    body: "Good mug",
    displayName: "Ann",
    verifiedPurchase: true,
    createdAt: MS,
  }

  it("drops createdAt, adds dateText and keeps the reply absent", () => {
    expect(toItem(review, "en-US")).toEqual({
      id: "rev_1",
      rating: 4,
      title: "Nice",
      body: "Good mug",
      displayName: "Ann",
      verifiedPurchase: true,
      dateText: "Jan 2, 2026",
      reply: null,
    })
    expect(toItem({ ...review, reply: null }, "en-US").reply).toBeNull()
  })

  it("formats the store reply date in the same language", () => {
    const item = toItem({ ...review, reply: { body: "Thanks", repliedAt: MS } }, "bad locale!")
    expect(item.reply).toEqual({ body: "Thanks", dateText: "Jan 2, 2026" })
    expect(item).not.toHaveProperty("createdAt")
  })
})
