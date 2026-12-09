import { describeOnTargets } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import type { CtxActor } from "../../../ctx"
import { sqlitePlatform } from "../../__testing__/sqlitePlatform"
import { csvCell } from "./csv"
import { REPORT_EXPORT_EVENT } from "./events"
import { type ReportExportCtx, startReportExport } from "./startExport"
import { ReportExportError } from "./types"

const NOW = Date.UTC(2026, 0, 1, 12)

const ADMIN: CtxActor = {
  type: "admin",
  id: 7,
  permissions: new Set(["reports:read", "orders:read", "customers:read", "stock:read"]),
}

function ctxOf(
  platform: ReturnType<typeof sqlitePlatform>,
  overrides: Partial<ReportExportCtx> = {},
): ReportExportCtx {
  return {
    platform,
    channelId: 1,
    now: NOW,
    actor: ADMIN,
    requestId: "req-1",
    hasEmailProvider: true,
    permissions: ADMIN.permissions,
    ...overrides,
  }
}

describeOnTargets("start report export", (getDb) => {
  it("fails clearly when the e-mail provider is missing", async () => {
    const platform = sqlitePlatform(getDb())
    await expect(
      startReportExport(ctxOf(platform, { hasEmailProvider: false }), {
        kind: "orders",
        from: "2026-01-01",
        to: "2026-01-02",
      }),
    ).rejects.toMatchObject({ code: "EXPORT_UNAVAILABLE", status: 500 })
  })

  it("fails clearly when storage cannot sign a link", async () => {
    const platform = sqlitePlatform(getDb())
    platform.storage = {
      ...platform.storage,
      signedUrl: async () => {
        throw new Error("no presigner")
      },
    }
    await expect(startReportExport(ctxOf(platform), { kind: "customers" })).rejects.toBeInstanceOf(
      ReportExportError,
    )
  })

  it("rejects a missing data permission", async () => {
    const platform = sqlitePlatform(getDb())
    const permissions = new Set(["reports:read"])
    await expect(
      startReportExport(ctxOf(platform, { permissions }), {
        kind: "orders",
        from: "2026-01-01",
        to: "2026-01-02",
      }),
    ).rejects.toMatchObject({ code: "EXPORT_FORBIDDEN", status: 403 })
    expect(getDb().prepare("SELECT count(*) AS n FROM outbox").get()).toEqual({ n: 0 })
  })

  it("queues the job and audits the request id", async () => {
    const db = getDb()
    const platform = sqlitePlatform(db)
    await startReportExport(ctxOf(platform), {
      kind: "orders",
      from: "2026-01-01",
      to: "2026-01-02",
    })
    const event = db
      .prepare("SELECT event, payload, request_id FROM outbox WHERE event = ?")
      .get(REPORT_EXPORT_EVENT) as { event: string; payload: string; request_id: string }
    expect(JSON.parse(event.payload)).toMatchObject({
      kind: "orders",
      channelId: 1,
      adminUserId: 7,
      from: "2026-01-01",
      to: "2026-01-02",
    })
    expect(event.request_id).toBe("req-1")
    const audit = db
      .prepare("SELECT request_id FROM audit_log WHERE entity_type = 'report_export'")
      .get() as { request_id: string }
    expect(audit.request_id).toBe("req-1")
  })

  it("requires a range for orders", async () => {
    const platform = sqlitePlatform(getDb())
    await expect(startReportExport(ctxOf(platform), { kind: "order_lines" })).rejects.toMatchObject(
      { code: "EXPORT_BAD_REQUEST" },
    )
  })
})

describe("csvCell", () => {
  it("guards text but keeps negative numbers numeric", () => {
    expect(csvCell("-5+1")).toBe("'-5+1")
    expect(csvCell(-5)).toBe("-5")
    expect(csvCell("-5.00")).toBe("-5.00")
  })
})
