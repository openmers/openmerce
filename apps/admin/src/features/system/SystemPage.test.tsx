import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const status = {
  version: "1.4.2",
  migrations: {
    applied: 36,
    latest: "0035_documents.sql",
    check: { status: "ok" as const, pending: 0 },
  },
  outbox: { pending: 12, failed: 5, dead: 2 },
  backup: "configured",
  time: 1_700_000_000_000,
}

describe("SystemPage", () => {
  it("renders version, migration state and outbox counts with an outbox link", async () => {
    mockApi({
      "admin.me": me(["audit:read"]),
      "admin.system.status": () => status,
    })
    renderApp("/settings/system?embedded=1")

    expect(await screen.findByText("1.4.2")).toBeInTheDocument()
    expect(screen.getByText("36")).toBeInTheDocument()
    expect(screen.getByText("0035_documents.sql")).toBeInTheDocument()
    expect(screen.getByText("Up to date")).toBeInTheDocument()
    expect(screen.getByText("12")).toBeInTheDocument()
    expect(screen.getByText("5")).toBeInTheDocument()
    expect(screen.getByText("2")).toBeInTheDocument()
    expect(screen.getByText("Server time")).toBeInTheDocument()

    expect(
      screen.getByRole("link", { name: "Inspect failed and dead jobs in the outbox" }),
    ).toHaveAttribute("href", expect.stringContaining("/settings/outbox"))
  })

  it("shows pending and unknown migration checks", async () => {
    mockApi({
      "admin.me": me(["audit:read"]),
      "admin.system.status": () => ({
        ...status,
        migrations: { ...status.migrations, check: { status: "pending", pending: 3 } },
      }),
    })
    renderApp("/settings/system?embedded=1")
    expect(await screen.findByText("Pending (3)")).toBeInTheDocument()
  })

  it("shows unknown when the runtime cannot list migration files", async () => {
    mockApi({
      "admin.me": me(["audit:read"]),
      "admin.system.status": () => ({
        ...status,
        migrations: { ...status.migrations, check: { status: "unknown", pending: 0 } },
      }),
    })
    renderApp("/settings/system?embedded=1")
    expect(await screen.findByText("Unknown")).toBeInTheDocument()
  })
})
