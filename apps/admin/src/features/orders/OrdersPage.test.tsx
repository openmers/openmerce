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

  it("filters by state from the first page", async () => {
    const api = mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.list": () => ({
        items: [
          {
            id: "ord_1",
            number: "1001",
            state: "placed",
            paymentStatus: "paid",
            currency: "EUR",
            totalGross: 1000,
            stockException: false,
            placedAt: 0,
          },
        ],
        nextCursor: "c2",
      }),
      "admin.payments.pendingTransfers": () => ({ items: [] }),
      "admin.payments.methodMismatches": () => ({ items: [] }),
    })
    const user = userEvent.setup()
    renderApp("/orders?embedded=1")
    await screen.findByRole("cell", { name: "1001" })
    await user.click(screen.getByRole("button", { name: "Next" }))
    await waitFor(() =>
      expect(api.callsTo("admin.orders.list").at(-1)?.input).toMatchObject({ cursor: "c2" }),
    )

    await user.click(screen.getByRole("combobox", { name: "Status filter" }))
    await user.click(await screen.findByRole("option", { name: "Completed" }))

    await waitFor(() =>
      expect(api.callsTo("admin.orders.list").at(-1)?.input).toEqual({
        limit: 20,
        state: "completed",
      }),
    )
  })

  it("sends the placed-at day range as local epoch ms and restarts paging", async () => {
    const api = mockApi({
      "admin.me": me(["orders:read"]),
      "admin.orders.list": () => ({ items: [], nextCursor: null }),
      "admin.payments.pendingTransfers": () => ({ items: [] }),
      "admin.payments.methodMismatches": () => ({ items: [] }),
    })
    const user = userEvent.setup()
    renderApp("/orders?embedded=1")
    const pick = async (index: number, day: string) => {
      const opener = (await screen.findAllByRole("button", { name: "Open calendar" }))[index]
      if (!opener) throw new Error("calendar button missing")
      await user.click(opener)
      const cell = await waitFor(() => {
        const found = [...document.querySelectorAll<HTMLElement>("[data-calendar-day]")].find(
          (el) => !el.hasAttribute("data-outside-month") && el.textContent?.trim() === day,
        )
        if (!found) throw new Error("calendar not open")
        return found
      })
      await user.click(cell)
    }
    const now = new Date()
    await pick(0, "10")
    await pick(1, "12")
    await waitFor(() =>
      expect(api.callsTo("admin.orders.list").at(-1)?.input).toEqual({
        limit: 20,
        from: new Date(now.getFullYear(), now.getMonth(), 10).getTime(),
        to: new Date(now.getFullYear(), now.getMonth(), 13).getTime(),
      }),
    )
  })

  it("hints number-only search without customers:read_pii", async () => {
    setup(["orders:read"])
    renderApp("/orders?embedded=1")
    expect(await screen.findByPlaceholderText("Search order number")).toBeInTheDocument()
  })
})
