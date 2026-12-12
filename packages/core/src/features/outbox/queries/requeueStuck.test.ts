import { outbox } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { eq } from "drizzle-orm"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { enqueueStatement } from "../enqueueStatement"
import { OUTBOX_LIMITS } from "../types"
import { requeueStuck } from "./requeueStuck"

const NOW = 1_700_000_000_000
const STALE = NOW - OUTBOX_LIMITS.claimTimeoutMs - 1

describeOnTargets("outbox requeueStuck attempts", (getDb) => {
  const platform = () => sqlitePlatform(getDb())

  it("counts a timed-out claim as an attempt and kills the row at the limit", async () => {
    const p = platform()
    await p.atomic([
      enqueueStatement(
        p.db,
        {
          publicId: "evt_live",
          kind: "notify",
          event: "notify.send",
          payload: { recipient: "a@x.com" },
        },
        NOW,
      ),
      enqueueStatement(
        p.db,
        {
          publicId: "evt_crash",
          kind: "notify",
          event: "notify.send",
          payload: { recipient: "b@x.com" },
        },
        NOW,
      ),
    ])
    await p.atomic([
      p.db
        .update(outbox)
        .set({ status: "sending", claimedAt: STALE, attempts: 2 })
        .where(eq(outbox.publicId, "evt_live"))
        .toSQL(),
      p.db
        .update(outbox)
        .set({ status: "sending", claimedAt: STALE, attempts: OUTBOX_LIMITS.maxAttempts - 1 })
        .where(eq(outbox.publicId, "evt_crash"))
        .toSQL(),
    ])

    expect(await requeueStuck(p, { now: NOW })).toBe(2)

    const rows = await p.db.select().from(outbox).orderBy(outbox.id)
    const live = rows.find((r) => r.publicId === "evt_live")
    const crash = rows.find((r) => r.publicId === "evt_crash")
    expect(live).toMatchObject({ status: "failed", attempts: 3, claimedAt: null })
    expect(crash).toMatchObject({
      status: "dead",
      attempts: OUTBOX_LIMITS.maxAttempts,
      payload: {},
    })
    const notices = rows.filter((r) => r.event === "outbox.dead")
    expect(notices).toHaveLength(1)
    expect(notices[0]?.payload).toMatchObject({ outbox_id: crash?.id, topic: "notify.send" })

    // A second sweep finds nothing: the dead row is never requeued again.
    expect(await requeueStuck(p, { now: NOW + 1 })).toBe(0)
  })
})
