import { outbox } from "@openmers/db"
import { assertNoFullScan, describeOnTargets } from "@openmers/test-utils"
import { eq } from "drizzle-orm"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { enqueueStatement } from "../enqueueStatement"
import { countByStatus, countByStatusQuery } from "./countByStatus"

const NOW = 1_700_000_000_000

describeOnTargets("outbox countByStatus", (getDb) => {
  const platform = () => sqlitePlatform(getDb())

  it("counts pending, failed and dead rows and ignores other statuses", async () => {
    const p = platform()
    await p.atomic(
      ["evt_p1", "evt_p2", "evt_f1", "evt_d1", "evt_s1", "evt_x1"].map((publicId) =>
        enqueueStatement(p.db, { publicId, kind: "event", payload: {} }, NOW),
      ),
    )
    await p.atomic(
      (["failed", "dead", "sent", "sending"] as const).map((status, index) => {
        const publicId = ["evt_f1", "evt_d1", "evt_s1", "evt_x1"][index] ?? ""
        return p.db.update(outbox).set({ status }).where(eq(outbox.publicId, publicId)).toSQL()
      }),
    )

    expect(await countByStatus(p)).toEqual({ pending: 2, failed: 1, dead: 1 })
  })

  it("returns zeroes for an empty queue and reads through the status index", async () => {
    const p = platform()
    expect(await countByStatus(p)).toEqual({ pending: 0, failed: 0, dead: 0 })
    assertNoFullScan(getDb(), countByStatusQuery(p.db).toSQL())
  })
})
