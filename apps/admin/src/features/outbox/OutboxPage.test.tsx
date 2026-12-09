import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const dead = {
  id: "evt_dead1",
  kind: "webhook",
  topic: "order.placed",
  attempts: 10,
  lastError: "HTTP 500",
  updatedAt: 1_700_000_000_000,
}

describe("OutboxPage", () => {
  it("lists dead jobs and requeues one after confirming", async () => {
    const api = mockApi({
      "admin.me": me(["outbox:read", "outbox:write"]),
      "admin.outbox.listDead": () => ({ items: [dead], nextCursor: null }),
      "admin.outbox.requeue": () => ({ ok: true }),
    })
    const user = userEvent.setup()
    renderApp("/settings/outbox?embedded=1")

    expect(await screen.findByRole("cell", { name: "webhook" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "order.placed" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "HTTP 500" })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Requeue" }))
    const dialog = await screen.findByRole("dialog", { hidden: true })
    await user.click(within(dialog).getByRole("button", { name: "Requeue" }))

    await waitFor(() =>
      expect(api.callsTo("admin.outbox.requeue")[0]?.input).toEqual({ id: "evt_dead1" }),
    )
  })

  it("hides Requeue without outbox:write", async () => {
    mockApi({
      "admin.me": me(["outbox:read"]),
      "admin.outbox.listDead": () => ({ items: [dead], nextCursor: null }),
    })
    renderApp("/settings/outbox?embedded=1")

    expect(await screen.findByRole("cell", { name: "webhook" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Requeue" })).not.toBeInTheDocument()
  })
})
