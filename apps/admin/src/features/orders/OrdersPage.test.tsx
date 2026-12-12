import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

function setup(permissions: string[]) {
  return mockApi({
    "admin.me": me(permissions),
    "admin.orders.list": () => ({ items: [], nextCursor: null }),
    "admin.payments.pendingTransfers": () => ({ items: [] }),
    "admin.payments.methodMismatches": () => ({ items: [] }),
  })
}

describe("OrdersPage search", () => {
  it("sends the typed term once, debounced", async () => {
    const api = setup(["orders:read", "customers:read_pii"])
    renderApp("/orders?embedded=1")
    const box = await screen.findByPlaceholderText("Search order number or email")
    await userEvent.type(box, "alice")
    await waitFor(() =>
      expect(api.callsTo("admin.orders.list").at(-1)?.input).toMatchObject({ q: "alice" }),
    )
    const qs = api.callsTo("admin.orders.list").map((c) => (c.input as { q?: string }).q)
    expect(qs.filter((q) => q !== undefined)).toEqual(["alice"])
  })

  it("hints number-only search without customers:read_pii", async () => {
    setup(["orders:read"])
    renderApp("/orders?embedded=1")
    expect(await screen.findByPlaceholderText("Search order number")).toBeInTheDocument()
  })
})
