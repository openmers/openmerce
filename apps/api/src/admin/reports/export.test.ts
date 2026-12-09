import { memoryStorage } from "@openmers/core"
import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { cookieOf, harness, NOW, pair, setupAndLogin } from "../products/__testing__/harness"

const email = { send: async () => ({ providerId: "p" }) }

describe("admin reports export", () => {
  it("queues an export and audits the request", async () => {
    const h = await harness({ notify: { email }, storage: memoryStorage() })
    const cookie = await setupAndLogin(h)
    const res = await h.call(
      "reports/export",
      { kind: "orders", from: "2026-01-01", to: "2026-01-02" },
      cookie,
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ json: { queued: true } })
    const event = h.sqlite.write
      .prepare("SELECT event, request_id FROM outbox WHERE event = 'report.export'")
      .get() as { event: string; request_id: string }
    expect(event.request_id).toBeTruthy()
    const audit = h.sqlite.write
      .prepare("SELECT request_id FROM audit_log WHERE entity_type = 'report_export'")
      .get() as { request_id: string }
    expect(audit.request_id).toBeTruthy()
  })

  it("rejects an admin without the data permission", async () => {
    const h = await harness({ notify: { email }, storage: memoryStorage() })
    await setupAndLogin(h)
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_reporter",
      name: "Reporter",
      email: "reporter@example.com",
      password: "reporter-pass-123",
      role: { code: "report_reader", permissions: ["reports:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "reporter@example.com",
      password: "reporter-pass-123",
    })
    const cookie = pair(cookieOf(login))
    const res = await h.call("reports/export", { kind: "customers" }, cookie)
    expect(res.status).toBe(403)
  })

  it("fails clearly when no e-mail provider is configured", async () => {
    const h = await harness({ storage: memoryStorage() })
    const cookie = await setupAndLogin(h)
    const res = await h.call("reports/export", { kind: "stock" }, cookie)
    expect(res.status).toBe(500)
    const body = (await res.json()) as { json: { code: string } }
    expect(body.json.code).toBe("EXPORT_UNAVAILABLE")
  })
})
