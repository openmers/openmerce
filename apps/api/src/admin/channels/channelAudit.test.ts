import { describe, expect, it } from "vitest"
import { twoChannels } from "../__testing__/twoChannels"
import { HOST } from "../products/__testing__/harness"

type Row = {
  action: string
  actor_type: string
  entity_public_id: string
  before: string | null
  after: string | null
}

async function setup() {
  const t = await twoChannels()
  const rows = (action: string) =>
    t.h.sqlite.write
      .prepare(
        "SELECT action, actor_type, entity_public_id, before, after FROM audit_log WHERE action = ?",
      )
      .all(action) as Row[]
  const version = async () => {
    const res = await t.asOwner("channels/get", { id: "chn_main" })
    return (res.body as { version: number }).version
  }
  return { ...t, rows, version }
}

const main = {
  id: "chn_main",
  defaultCurrency: "EUR",
  currencies: ["EUR"],
  defaultLang: "en",
  langs: ["en"],
  timezone: "UTC",
}

describe("admin.channels audit", () => {
  it("update writes the changed fields; an unchanged save or a conflict writes none", async () => {
    const t = await setup()
    const current = (await t.asOwner("channels/get", { id: "chn_main" })).body as typeof main
    const same = { ...main, ...current, id: "chn_main" }
    const v = await t.version()
    const unchanged = {
      id: same.id,
      defaultCurrency: same.defaultCurrency,
      currencies: same.currencies,
      defaultLang: same.defaultLang,
      langs: same.langs,
      timezone: same.timezone,
    }
    expect((await t.asOwner("channels/update", { ...unchanged, version: v })).status).toBe(200)
    expect(t.rows("channels:update")).toEqual([])

    const changed = { ...unchanged, timezone: "Europe/Berlin", version: v + 1 }
    expect((await t.asOwner("channels/update", changed)).status).toBe(200)
    const [row] = t.rows("channels:update")
    expect(row).toMatchObject({ actor_type: "admin", entity_public_id: "chn_main" })
    expect(JSON.parse(row?.before ?? "")).toEqual({ timezone: same.timezone })
    expect(JSON.parse(row?.after ?? "")).toEqual({ timezone: "Europe/Berlin" })

    // Stale version: CONFLICT, and no second row.
    const stale = { ...unchanged, timezone: "Asia/Tokyo", version: v }
    expect((await t.asOwner("channels/update", stale)).status).toBe(409)
    expect(t.rows("channels:update")).toHaveLength(1)
  })

  it("domain add, setPrimary and remove each write one row; failures write none", async () => {
    const t = await setup()
    const add = await t.asOwner("channels/domains/add", { id: "chn_main", domain: "Other.test" })
    expect(add.status).toBe(200)
    const [added] = t.rows("channels:domain_add")
    expect(added).toMatchObject({ actor_type: "admin", entity_public_id: "chn_main" })
    expect(JSON.parse(added?.after ?? "")).toEqual({ domain: "other.test", isPrimary: false })
    expect(
      (await t.asOwner("channels/domains/add", { id: "chn_main", domain: "other.test" })).status,
    ).toBe(409)
    expect(t.rows("channels:domain_add")).toHaveLength(1)

    // Already primary: nothing changes, nothing is audited.
    await t.asOwner("channels/domains/setPrimary", { id: "chn_main", domain: HOST })
    expect(t.rows("channels:domain_set_primary")).toEqual([])
    const swap = { id: "chn_main", domain: "other.test" }
    expect((await t.asOwner("channels/domains/setPrimary", swap)).status).toBe(200)
    const [primary] = t.rows("channels:domain_set_primary")
    expect(JSON.parse(primary?.before ?? "")).toEqual({ primary: HOST })
    expect(JSON.parse(primary?.after ?? "")).toEqual({ primary: "other.test" })

    // The request's own host is locked: no row; another secondary is removed with one row.
    expect(
      (await t.asOwner("channels/domains/remove", { id: "chn_main", domain: HOST })).status,
    ).toBe(409)
    expect(t.rows("channels:domain_remove")).toEqual([])
    await t.asOwner("channels/domains/add", { id: "chn_main", domain: "extra.test" })
    const removed = await t.asOwner("channels/domains/remove", {
      id: "chn_main",
      domain: "extra.test",
    })
    expect(removed.status).toBe(200)
    const [gone] = t.rows("channels:domain_remove")
    expect(JSON.parse(gone?.before ?? "")).toEqual({ domain: "extra.test", isPrimary: false })
  })
})
