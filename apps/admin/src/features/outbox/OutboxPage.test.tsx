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
  status: "dead",
  attempts: 10,
  lastError: "HTTP 500",
  nextAttemptAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
}

const pending = {
  ...dead,
  id: "evt_pend1",
  status: "pending",
  attempts: 0,
  lastError: null,
}

function rows(input: unknown) {
  const status = (input as { status?: string }).status
  if (status === "pending") return { items: [pending], nextCursor: null }
  if (status === "dead") return { items: [dead], nextCursor: null }
  return { items: [], nextCursor: null }
}

describe("OutboxPage", () => {
  it("lists dead jobs and requeues one after confirming", async () => {
    const api = mockApi({
      "admin.me": me(["outbox:read", "outbox:write"]),
      "admin.outbox.list": rows,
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

  it("filters by status and hides Requeue for non-dead rows", async () => {
    const api = mockApi({
      "admin.me": me(["outbox:read", "outbox:write"]),
      "admin.outbox.list": rows,
    })
    const user = userEvent.setup()
    renderApp("/settings/outbox?embedded=1")

    await waitFor(() =>
      expect(api.callsTo("admin.outbox.list")[0]?.input).toMatchObject({ status: "dead" }),
    )
    expect(await screen.findByRole("button", { name: "Requeue" })).toBeInTheDocument()

    await user.click(screen.getByRole("tab", { name: "Pending" }))

    expect(await screen.findByRole("cell", { name: "pending" })).toBeInTheDocument()
    expect(api.callsTo("admin.outbox.list").at(-1)?.input).toMatchObject({ status: "pending" })
    expect(screen.queryByRole("button", { name: "Requeue" })).not.toBeInTheDocument()
  })

  it("hides Requeue without outbox:write", async () => {
    mockApi({
      "admin.me": me(["outbox:read"]),
      "admin.outbox.list": rows,
    })
    renderApp("/settings/outbox?embedded=1")

    expect(await screen.findByRole("cell", { name: "webhook" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Requeue" })).not.toBeInTheDocument()
  })
})
