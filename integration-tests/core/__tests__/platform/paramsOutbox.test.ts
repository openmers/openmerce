import { claimBatch, defineHandlers, enqueueStatement, runOutboxOnce } from "@openmers/core"
import { describeOnTargets, withD1ParamLimit } from "@openmers/test-utils"
import type Database from "better-sqlite3"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../../../../packages/core/src/features/__testing__/sqlitePlatform"

const NOW = 1_700_000_000_000

async function seedJobs(getDb: () => Database.Database, count: number) {
  const p = sqlitePlatform(withD1ParamLimit(getDb()))
  for (let i = 0; i < count; i++) {
    await p.atomic([
      enqueueStatement(p.db, { publicId: `evt_${i}`, kind: "notify", payload: { i } }, NOW),
    ])
  }
  return p
}

describeOnTargets("D1 bound-parameter limit: outbox", (getDb) => {
  it("claimBatch claims more than 100 rows in one atomic batch", async () => {
    const p = await seedJobs(getDb, 120)
    expect(await claimBatch(p, { now: NOW, limit: 120 })).toHaveLength(120)
    expect(await claimBatch(p, { now: NOW, limit: 120 })).toEqual([])
  }, 30_000)

  it("runOutboxOnce loads more than 100 claimed ids through chunked reads", async () => {
    const p = await seedJobs(getDb, 120)
    const seen: string[] = []
    const handlers = defineHandlers({
      notify: (job) => {
        seen.push(job.publicId)
      },
    })
    const counters = await runOutboxOnce(p, handlers, { now: NOW, limit: 120 })
    expect(counters).toEqual({ claimed: 120, sent: 120, failed: 0, dead: 0 })
    expect(seen).toHaveLength(120)
  }, 30_000)
})
