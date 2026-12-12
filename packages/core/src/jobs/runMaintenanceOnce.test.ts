import { auditAnchors, auditLog, outbox, scheduledRuns } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { eq } from "drizzle-orm"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../features/__testing__/sqlitePlatform"
import { anchorDay, auditStatement, verifyChain } from "../features/audit"
import { enqueueStatement } from "../features/outbox"
import { MAINTENANCE_PERIOD_MS, MAINTENANCE_TASKS, runMaintenanceOnce } from "./runMaintenanceOnce"

// Period boundary (an exact multiple of 5 min): keeps the period key computation stable in tests.
const NOW = 1_700_000_100_000
const KEK = "test-kek-0123456789abcdef0123456789abcdef"

describeOnTargets("runMaintenanceOnce", (getDb) => {
  const platform = () => sqlitePlatform(getDb())

  it("runs once per period; a second trigger in the same period does nothing", async () => {
    const p = platform()
    await p.atomic([
      enqueueStatement(
        p.db,
        { publicId: "evt_old", kind: "notify", payload: {} },
        NOW - 604_800_000,
      ),
    ])
    await p.atomic([
      p.db.update(outbox).set({ status: "sent" }).where(eq(outbox.publicId, "evt_old")).toSQL(),
    ])

    const first = await runMaintenanceOnce(p, { now: NOW })
    expect(first.period).toBe(Math.floor(NOW / MAINTENANCE_PERIOD_MS) * MAINTENANCE_PERIOD_MS)
    expect(first.tasks.purgeSent).toEqual({ ran: true, affected: 1 })
    expect(first.tasks.requeueStuck.ran).toBe(true)
    expect(first.tasks.purgeIdempotency.ran).toBe(true)
    expect(first.tasks.purgeExpiredCarts).toEqual({ ran: true, affected: 0 })
    expect(first.tasks.autoCompleteDelivered).toEqual({ ran: true, affected: 0 })
    expect(await p.db.select().from(outbox)).toHaveLength(0)

    const second = await runMaintenanceOnce(p, { now: NOW + 1_000 })
    expect(second.tasks).toEqual({
      requeueStuck: { ran: false, affected: 0 },
      purgeSent: { ran: false, affected: 0 },
      purgeIdempotency: { ran: false, affected: 0 },
      sealAudit: { ran: false, affected: 0 },
      archiveAudit: { ran: false, affected: 0 },
      retainAudit: { ran: false, affected: 0 },
      sweepPendingMedia: { ran: false, affected: 0 },
      sweepCartUploads: { ran: false, affected: 0 },
      purgeExpiredCarts: { ran: false, affected: 0 },
      remindAbandonedCarts: { ran: false, affected: 0 },
      notifyBackInStock: { ran: false, affected: 0 },
      expirePriceLists: { ran: false, affected: 0 },
      verifyReports: { ran: false, affected: 0 },
      retentionSweep: { ran: false, affected: 0 },
      autoCompleteDelivered: { ran: false, affected: 0 },
      deadManSwitch: { ran: false, affected: 0 },
    })

    const runs = await p.db.select().from(scheduledRuns)
    expect(runs).toHaveLength(16)
    expect(runs.map((row) => row.task).sort()).toEqual(Object.values(MAINTENANCE_TASKS).sort())
    expect(runs.every((row) => row.status === "done" && row.finishedAt !== null)).toBe(true)
  })

  it("runs again in a new period", async () => {
    const p = platform()
    await runMaintenanceOnce(p, { now: NOW })
    const next = await runMaintenanceOnce(p, { now: NOW + MAINTENANCE_PERIOD_MS })
    expect(next.period).toBe(NOW + MAINTENANCE_PERIOD_MS)
    expect(next.tasks.purgeSent.ran).toBe(true)
    expect(await p.db.select().from(scheduledRuns)).toHaveLength(30)
  })

  it("seals the audit chain and writes the daily anchor in the same tick", async () => {
    const p = platform()
    p.secrets = { kek: KEK }
    await p.atomic([
      auditStatement(
        p.db,
        { publicId: "aud_1", actor: { type: "admin", id: 1 }, action: "settings:write" },
        NOW,
      ),
    ])

    const result = await runMaintenanceOnce(p, { now: NOW })
    expect(result.tasks.sealAudit).toEqual({ ran: true, affected: 1 })

    const [row] = await p.db.select().from(auditLog)
    expect(row?.rowHash).toMatch(/^[0-9a-f]{64}$/)
    const anchors = await p.db.select().from(auditAnchors)
    expect(anchors).toHaveLength(1)
    expect(anchors[0]).toMatchObject({ day: anchorDay(NOW), lastSeq: 1, lastHash: row?.rowHash })
    await expect(verifyChain(p.db, { kek: KEK })).resolves.toMatchObject({
      ok: true,
      checked: 1,
      anchors: { ok: true, checked: 1 },
    })
  })

  it("archives and prunes inside the maintenance tick, then full verify passes", async () => {
    const p = platform()
    p.secrets = { kek: KEK }
    const OLD = Date.UTC(2020, 0, 15, 12)
    await p.atomic([
      auditStatement(
        p.db,
        { publicId: "aud_old_1", actor: { type: "system" }, action: "test:old:1" },
        OLD,
      ),
      auditStatement(
        p.db,
        { publicId: "aud_old_2", actor: { type: "system" }, action: "test:old:2" },
        OLD + 1,
      ),
      auditStatement(
        p.db,
        { publicId: "aud_new", actor: { type: "system" }, action: "test:new" },
        NOW,
      ),
    ])

    const result = await runMaintenanceOnce(p, { now: NOW })
    expect(result.tasks.sealAudit).toEqual({ ran: true, affected: 3 })
    expect(result.tasks.archiveAudit).toEqual({ ran: true, affected: 1 })
    expect(result.tasks.retainAudit).toEqual({ ran: true, affected: 1 })
    expect((await p.db.select().from(auditLog)).map((row) => row.seq)).toEqual([2, 3])
    await expect(verifyChain(p.db, { kek: KEK, storage: p.storage })).resolves.toMatchObject({
      ok: true,
      anchors: { ok: true, checked: 1 },
    })
  })

  it("keeps every row when the archive write fails", async () => {
    const p = platform()
    p.secrets = { kek: KEK }
    const OLD = Date.UTC(2020, 0, 15, 12)
    await p.atomic([
      auditStatement(
        p.db,
        { publicId: "aud_old_1", actor: { type: "system" }, action: "test:old:1" },
        OLD,
      ),
      auditStatement(
        p.db,
        { publicId: "aud_old_2", actor: { type: "system" }, action: "test:old:2" },
        OLD + 1,
      ),
      auditStatement(
        p.db,
        { publicId: "aud_new", actor: { type: "system" }, action: "test:new" },
        NOW,
      ),
    ])
    p.storage.put = async () => {
      throw new Error("storage down")
    }

    const result = await runMaintenanceOnce(p, { now: NOW })
    expect(result.tasks.archiveAudit.error).toBe("storage down")
    expect(result.tasks.retainAudit.affected).toBe(0)
    expect(await p.db.select().from(auditLog)).toHaveLength(3)
  })

  it("keeps running later jobs when claiming or finishing a run fails", async () => {
    const p = platform()
    const atomic = p.atomic.bind(p)
    p.atomic = async (stmts) => {
      if (stmts.some((s) => /^update "scheduled_runs"/i.test(s.sql))) throw new Error("db blip")
      if (
        stmts.some(
          (s) =>
            /^insert into "scheduled_runs"/i.test(s.sql) &&
            s.params.includes(MAINTENANCE_TASKS.purgeSent),
        )
      ) {
        throw new Error("claim blip")
      }
      return atomic(stmts)
    }

    const result = await runMaintenanceOnce(p, { now: NOW })
    expect(result.tasks.requeueStuck).toEqual({ ran: true, affected: 0 })
    expect(result.tasks.purgeSent).toEqual({ ran: false, affected: 0, error: "claim blip" })
    expect(result.tasks.deadManSwitch.ran).toBe(true)
    expect(result.tasks.autoCompleteDelivered).toEqual({ ran: true, affected: 0 })
  })

  it("requeues a stuck sending row", async () => {
    const p = platform()
    await p.atomic([
      enqueueStatement(p.db, { publicId: "evt_1", kind: "notify", payload: {} }, NOW),
    ])
    await p.atomic([
      p.db
        .update(outbox)
        .set({ status: "sending", claimedAt: NOW - 300_001 })
        .where(eq(outbox.publicId, "evt_1"))
        .toSQL(),
    ])

    const result = await runMaintenanceOnce(p, { now: NOW })
    expect(result.tasks.requeueStuck).toEqual({ ran: true, affected: 1 })
    expect((await p.db.select().from(outbox))[0]?.status).toBe("failed")
  })
})
