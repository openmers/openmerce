import { describe, expect, it, vi } from "vitest"
import { insertCustomer, insertOrder, NOW, type Setup, setup } from "../merge/__testing__/seed"
import { cancelDeletion, DELETION_WAIT_MS, requestDeletion } from "./requestDeletion"
import { retentionSweep } from "./retentionSweep"
import { setLegalHold } from "./setLegalHold"

const row = (s: Setup, id: number) =>
  s.conn
    .prepare("SELECT state, legal_hold, deletion_requested_at FROM customers WHERE id = ?")
    .get(id) as { state: string; legal_hold: number; deletion_requested_at: number | null }

const audits = (s: Setup, action: string) =>
  s.conn.prepare("SELECT count(*) FROM audit_log WHERE action = ?").pluck().get(action)

describe("customer deletion requests", () => {
  it("request is idempotent, keeps the first date and does not anonymize; cancel clears it", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })

    expect(await requestDeletion(s.platform, { customerId: c.id, now: NOW })).toEqual({
      requestedAt: NOW,
      changed: true,
    })
    expect(await requestDeletion(s.platform, { customerId: c.id, now: NOW + 5 })).toEqual({
      requestedAt: NOW,
      changed: false,
    })
    expect(row(s, c.id)).toMatchObject({ state: "active", deletion_requested_at: NOW })

    expect(await cancelDeletion(s.platform, { customerId: c.id })).toEqual({ changed: true })
    expect(await cancelDeletion(s.platform, { customerId: c.id })).toEqual({ changed: false })
    expect(row(s, c.id).deletion_requested_at).toBeNull()
  })

  it("refuses anonymized and merged customers", async () => {
    const s = await setup()
    const gone = insertCustomer(s.conn, { channelIds: [s.channelId], state: "anonymized" })
    const keep = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const alias = insertCustomer(s.conn, { channelIds: [s.channelId], mergedInto: keep.id })

    await expect(requestDeletion(s.platform, { customerId: gone.id })).rejects.toMatchObject({
      code: "CUSTOMER_ANONYMIZED",
    })
    await expect(cancelDeletion(s.platform, { customerId: alias.id })).rejects.toMatchObject({
      code: "CUSTOMER_MERGED",
    })
  })

  it("legal hold flips with one audit row per change and refuses anonymized rows", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const input = { customerPublicId: c.publicId, channelId: s.channelId, now: NOW }

    expect(await setLegalHold(s.platform, { ...input, on: true })).toEqual({ changed: true })
    expect(await setLegalHold(s.platform, { ...input, on: true })).toEqual({ changed: false })
    expect(row(s, c.id).legal_hold).toBe(1)
    expect(audits(s, "customers:legal_hold")).toBe(1)
    expect(await setLegalHold(s.platform, { ...input, on: false })).toEqual({ changed: true })
    expect(audits(s, "customers:legal_hold")).toBe(2)

    await expect(
      setLegalHold(s.platform, { ...input, channelId: s.otherChannelId, on: true }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
    const gone = insertCustomer(s.conn, { channelIds: [s.channelId], state: "anonymized" })
    await expect(
      setLegalHold(s.platform, { ...input, customerPublicId: gone.publicId, on: true }),
    ).rejects.toMatchObject({ code: "CUSTOMER_ANONYMIZED" })
  })

  it("sweep anonymizes only due requests without a hold and skips failures", async () => {
    const s = await setup()
    const due = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const fresh = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const held = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const orphan = insertCustomer(s.conn, { channelIds: [] })
    const due2 = insertCustomer(s.conn, { channelIds: [s.otherChannelId] })
    const untouched = insertCustomer(s.conn, { channelIds: [s.channelId] })
    const sweepAt = NOW + DELETION_WAIT_MS
    for (const c of [due, held, orphan, due2]) {
      await requestDeletion(s.platform, { customerId: c.id, now: NOW })
    }
    await requestDeletion(s.platform, { customerId: fresh.id, now: NOW + 1 })
    await setLegalHold(s.platform, {
      customerPublicId: held.publicId,
      channelId: s.channelId,
      on: true,
    })
    const log = vi.spyOn(console, "warn").mockImplementation(() => {})

    expect(await retentionSweep(s.platform, { now: sweepAt, pageSize: 2 })).toBe(2)
    expect(log).toHaveBeenCalledTimes(1)
    log.mockRestore()

    expect(row(s, due.id).state).toBe("anonymized")
    expect(row(s, due2.id).state).toBe("anonymized")
    for (const c of [fresh, held, orphan, untouched]) expect(row(s, c.id).state).toBe("active")
    expect(await retentionSweep(s.platform, { now: sweepAt + 1 })).toBe(1)
    expect(row(s, fresh.id).state).toBe("anonymized")
  })

  it("sweep skips a customer with an open order and retries the next day", async () => {
    const s = await setup()
    const c = insertCustomer(s.conn, { channelIds: [s.channelId] })
    insertOrder(s, s.channelId, c.id, 901)
    await requestDeletion(s.platform, { customerId: c.id, now: NOW })
    const sweepAt = NOW + DELETION_WAIT_MS
    const log = vi.spyOn(console, "warn").mockImplementation(() => {})

    expect(await retentionSweep(s.platform, { now: sweepAt })).toBe(0)
    expect(log).toHaveBeenCalledTimes(1)
    expect(log.mock.calls[0]?.[0]).toMatch(/open_orders=1 open_returns=0/)
    log.mockRestore()
    expect(row(s, c.id).state).toBe("active")

    s.conn.prepare("UPDATE orders SET state = 'completed' WHERE customer_id = ?").run(c.id)
    expect(await retentionSweep(s.platform, { now: sweepAt + 1 })).toBe(1)
    expect(row(s, c.id).state).toBe("anonymized")
  })
})
