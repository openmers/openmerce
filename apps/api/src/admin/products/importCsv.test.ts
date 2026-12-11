import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { cookieOf, HOST, harness, NOW, OWNER, pair, setupAndLogin } from "./__testing__/harness"

const HEADER = "sku,name,taxCategoryCode"
const csv = (...rows: string[]) => [HEADER, ...rows].join("\n")

type Row = {
  line: number
  ok: boolean
  status?: "created" | "updated" | "unchanged"
  code?: string
  message?: string
}
type Result = {
  dryRun: boolean
  total: number
  counts: { created: number; updated: number; unchanged: number; failed: number }
  rows: Row[]
}

async function login(h: Awaited<ReturnType<typeof harness>>, email: string, password: string) {
  const response = await h.call("auth/login", { email, password })
  expect(response.status).toBe(200)
  return pair(cookieOf(response))
}

describe("admin product CSV import endpoint", () => {
  it("previews without writing, then imports and stays unchanged on a repeat", async () => {
    const h = await harness()
    const products = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.products
    h.setup()
    const text = csv("CSV-1,One,standard", "CSV-2,Two,standard")

    const preview = await products.importCsv.$post({ json: { csv: text, dryRun: true } })
    expect(preview.status).toBe(200)
    const plan = (await preview.json()) as Result
    expect(plan).toMatchObject({
      dryRun: true,
      total: 2,
      counts: { created: 2, updated: 0, unchanged: 0, failed: 0 },
    })
    expect(plan.rows.map((row) => [row.line, row.ok, row.status])).toEqual([
      [2, true, "created"],
      [3, true, "created"],
    ])
    expect(
      ((await (await products.list.$post({ json: { limit: 10 } })).json()) as { items: unknown[] })
        .items,
    ).toHaveLength(0)

    const imported = await products.importCsv.$post({ json: { csv: text } })
    const result = (await imported.json()) as Result
    expect(result).toMatchObject({
      dryRun: false,
      counts: { created: 2, updated: 0, unchanged: 0, failed: 0 },
    })
    expect(
      ((await (await products.list.$post({ json: { limit: 10 } })).json()) as { items: unknown[] })
        .items,
    ).toHaveLength(2)

    const repeat = (await (
      await products.importCsv.$post({ json: { csv: text } })
    ).json()) as Result
    expect(repeat.counts).toEqual({ created: 0, updated: 0, unchanged: 2, failed: 0 })
  })

  it("keeps the line number of a bad row and still imports the valid rows", async () => {
    const h = await harness()
    const products = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.products
    h.setup()
    const text = csv("CSV-1,One,standard", "CSV-2,,standard", "CSV-3,Three,standard")

    const response = await products.importCsv.$post({ json: { csv: text } })
    expect(response.status).toBe(200)
    const result = (await response.json()) as Result
    expect(result.total).toBe(3)
    expect(result.counts).toEqual({ created: 2, updated: 0, unchanged: 0, failed: 1 })
    expect(result.rows).toMatchObject([
      { line: 2, ok: true, status: "created" },
      { line: 3, ok: false, code: "INVALID_INPUT", message: "missing required field(s): name" },
      { line: 4, ok: true, status: "created" },
    ])
  })

  it("applies the optional status column and rejects an unknown status", async () => {
    const h = await harness()
    const products = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.products
    h.setup()
    const text = [
      "sku,name,taxCategoryCode,status",
      "CSV-A,Alpha,standard,active",
      "CSV-B,Bravo,standard,",
      "CSV-C,Charlie,standard,live",
    ].join("\n")

    const response = await products.importCsv.$post({ json: { csv: text } })
    expect(response.status).toBe(200)
    const result = (await response.json()) as Result
    expect(result.counts).toEqual({ created: 2, updated: 0, unchanged: 0, failed: 1 })
    expect(result.rows).toMatchObject([
      { line: 2, ok: true, status: "created" },
      { line: 3, ok: true, status: "created" },
      { line: 4, ok: false, code: "INVALID_INPUT" },
    ])
    expect(result.rows[2]?.message).toBe('status must be draft, active or archived, got "live"')

    const list = (await (await products.list.$post({ json: { limit: 10 } })).json()) as {
      items: { name: string; status: string }[]
    }
    expect(list.items.find((item) => item.name === "Alpha")?.status).toBe("active")
    expect(list.items.find((item) => item.name === "Bravo")?.status).toBe("draft")
  })

  it("rejects more than 500 data rows at the boundary", async () => {
    const h = await harness()
    const products = rpcTestClient(h.app, HOST, await setupAndLogin(h)).admin.products
    const rows = Array.from({ length: 501 }, (_, index) => `CSV-${index},P${index},standard`)
    const response = await products.importCsv.$post({ json: { csv: csv(...rows) } })
    expect(response.status).toBe(400)
  })

  it("requires products:write", async () => {
    const h = await harness()
    expect((await h.call("setup/create", OWNER)).status).toBe(200)
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_import_reader",
      name: "Reader",
      email: "import-reader@example.com",
      password: "import-reader-123",
      role: { code: "import_reader", permissions: ["products:read"], channelId: 1 },
      now: NOW,
    })
    const products = rpcTestClient(
      h.app,
      HOST,
      await login(h, "import-reader@example.com", "import-reader-123"),
    ).admin.products
    expect(
      (await products.importCsv.$post({ json: { csv: csv("CSV-1,One,standard") } })).status,
    ).toBe(403)
  })
})
