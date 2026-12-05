import { describe, expect, it } from "vitest"
import { defineEvent } from "./defineEvent"
import type { EventMap, EventName, EventPayload } from "./types"

const ORDER_PLACED = defineEvent<"order.placed", { order: string; late: boolean }>("order.placed")
const STOCK_CHANGED = defineEvent<"stock.bucket_changed", { product: string; bucket: string }>(
  "stock.bucket_changed",
)

describe("defineEvent", () => {
  it("keeps the name and writes nothing else", () => {
    expect(ORDER_PLACED).toEqual({ name: "order.placed" })
  })

  it("rejects names without a dot or with uppercase/space", () => {
    expect(() => defineEvent("order")).toThrow(RangeError)
    expect(() => defineEvent("Order.Placed")).toThrow(RangeError)
    expect(() => defineEvent("order. placed")).toThrow(RangeError)
  })

  it("maps a name to its payload type", () => {
    const name: EventName<typeof ORDER_PLACED> = "order.placed"
    const payload: EventPayload<typeof ORDER_PLACED> = { order: "ord_1", late: false }
    expect(name).toBe("order.placed")
    expect(payload.order).toBe("ord_1")
  })

  it("builds a name → payload map from a feature's event tuple", () => {
    const events = [ORDER_PLACED, STOCK_CHANGED] as const
    const map: EventMap<typeof events> = {
      "order.placed": { order: "ord_1", late: true },
      "stock.bucket_changed": { product: "prd_1", bucket: "low" },
    }
    expect(Object.keys(map).sort()).toEqual(["order.placed", "stock.bucket_changed"])
  })
})
