import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { DAY, deliver, NOW, placeOrder, salesRow, seed } from "../__testing__/fixtures"
import { verifyRecentDays } from "./verifyRecentDays"

describeOnTargets("reports.verify", (getDb) => {
  it("repairs a deliberately corrupted summary and reports the mismatch", async () => {
    const s = seed(getDb())
    const { platform } = await placeOrder(s, "USD", 2, 1000, 1200)
    await deliver(s, { platform, now: NOW }, "order.placed")

    s.db
      .prepare('UPDATE "stats_daily_sales" SET "gross" = 9999 WHERE "day" = ? AND "channel_id" = ?')
      .run(DAY, s.channel)

    const mismatches = await verifyRecentDays(platform, { now: NOW })
    expect(mismatches).toBeGreaterThanOrEqual(1)
    expect(salesRow(s, "USD")?.gross).toBe(2400)
  })
})
