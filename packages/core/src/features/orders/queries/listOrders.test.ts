import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { NOW, seed } from "../../fulfillment/__testing__/seed"
import { listOrders } from "./listOrders"

const DAY = 86_400_000

describeOnTargets("listOrders placed-at range", (getDb) => {
  it("keeps from inclusive and to exclusive", async () => {
    const s = seed(getDb())
    getDb()
      .prepare("UPDATE orders SET placed_at = ? WHERE number = '2026-2'")
      .run(NOW + DAY)
    const platform = sqlitePlatform(getDb())
    const numbers = async (range: { from?: number; to?: number }) =>
      (await listOrders(platform, { channelId: s.channel, ...range })).items.map((o) => o.number)

    expect(await numbers({})).toEqual(["2026-2", "2026-1"])
    expect(await numbers({ from: NOW })).toEqual(["2026-2", "2026-1"])
    expect(await numbers({ from: NOW + 1 })).toEqual(["2026-2"])
    expect(await numbers({ to: NOW + DAY })).toEqual(["2026-1"])
    expect(await numbers({ from: NOW, to: NOW })).toEqual([])
    expect(await numbers({ from: NOW + DAY, to: NOW + DAY + 1 })).toEqual(["2026-2"])
  })
})
