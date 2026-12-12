import { afterEach, describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { closeHarnesses, HOST, harness, setupAndLogin } from "./__testing__/harness"

afterEach(closeHarnesses)

type Row = { actor_type: string; before: string; after: string }

async function setup() {
  const h = await harness()
  const tax = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.tax
  const rows = (action: string) =>
    (
      h.sqlite.write
        .prepare("SELECT actor_type, before, after FROM audit_log WHERE action = ? ORDER BY seq")
        .all(action) as Row[]
    ).map((row) => ({ ...row, before: JSON.parse(row.before), after: JSON.parse(row.after) }))
  const list = (await (await tax.categories.list.$post({ json: {} })).json()) as {
    zones: { id: string; name: string }[]
  }
  const zoneId = list.zones.find((zone) => zone.name === "TR")?.id ?? ""
  return { tax, rows, zoneId }
}

describe("admin.tax audit", () => {
  it("rates/set writes the previous and new rate; an unchanged rate writes none", async () => {
    const { tax, rows, zoneId } = await setup()
    const json = { zoneId, categoryCode: "standard", rateBp: 1800 }
    expect(await (await tax.rates.set.$post({ json })).json()).toEqual({ change: "updated" })
    expect(await (await tax.rates.set.$post({ json })).json()).toEqual({ change: "unchanged" })
    expect(rows("tax:rate_set")).toEqual([
      {
        actor_type: "admin",
        before: { zoneId, categoryCode: "standard", rateBp: 2000 },
        after: { zoneId, categoryCode: "standard", rateBp: 1800 },
      },
    ])
  })

  it("presets/use writes the changed rates; a preset already in place writes none", async () => {
    const { tax, rows, zoneId } = await setup()
    await tax.presets.use.$post({ json: { country: "TR" } })
    expect(rows("tax:preset_apply")).toEqual([])

    await tax.rates.set.$post({ json: { zoneId, categoryCode: "standard", rateBp: 1800 } })
    expect((await tax.presets.use.$post({ json: { country: "TR" } })).status).toBe(200)
    expect(rows("tax:preset_apply")).toEqual([
      {
        actor_type: "admin",
        before: { country: "TR", zone: "TR", rates: { standard: 1800 } },
        after: { country: "TR", zone: "TR", rates: { standard: 2000 } },
      },
    ])
  })
})
