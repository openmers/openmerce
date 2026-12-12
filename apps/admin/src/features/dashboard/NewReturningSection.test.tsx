import { screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const range = { from: "2026-12-01", to: "2026-12-07" }

describe("Dashboard new vs returning customers", () => {
  it("renders customers, orders and revenue per group", async () => {
    mockApi({
      "admin.me": me(["reports:read"]),
      "admin.reports.newReturning": () => ({
        ...range,
        currencies: [
          {
            currency: "USD",
            newCustomers: 3,
            newOrders: 4,
            newTotal: 9900,
            returningCustomers: 2,
            returningOrders: 5,
            returningTotal: 12000,
          },
        ],
      }),
    })
    renderApp("/home?embedded=1")

    expect(
      await screen.findByRole("heading", { name: "New vs returning customers" }),
    ).toBeInTheDocument()
    const newRow = (await screen.findByRole("cell", { name: "New" })).closest("tr")
    const returningRow = screen.getByRole("cell", { name: "Returning" }).closest("tr")
    expect(within(newRow as HTMLElement).getByText("$99.00")).toBeInTheDocument()
    expect(within(newRow as HTMLElement).getByRole("cell", { name: "3" })).toBeInTheDocument()
    expect(within(returningRow as HTMLElement).getByText("$120.00")).toBeInTheDocument()
    expect(within(returningRow as HTMLElement).getByRole("cell", { name: "5" })).toBeInTheDocument()
  })

  it("shows an empty state", async () => {
    mockApi({
      "admin.me": me(["reports:read"]),
      "admin.reports.newReturning": () => ({ ...range, currencies: [] }),
    })
    renderApp("/home?embedded=1")

    expect(await screen.findByText("No customer orders in this period.")).toBeInTheDocument()
  })
})
