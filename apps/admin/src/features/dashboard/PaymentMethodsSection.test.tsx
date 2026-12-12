import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const range = { from: "2026-12-01", to: "2026-12-07" }

describe("Dashboard sales by payment method", () => {
  it("renders revenue per payment method and currency", async () => {
    mockApi({
      "admin.me": me(["reports:read"]),
      "admin.reports.paymentMethods": () => ({
        ...range,
        currencies: [
          {
            currency: "USD",
            items: [{ methodCode: "card", methodName: "Card", orderCount: 4, total: 9900 }],
          },
        ],
      }),
    })
    renderApp("/home?embedded=1")

    expect(
      await screen.findByRole("heading", { name: "Sales by payment method" }),
    ).toBeInTheDocument()
    expect(await screen.findByText("Card")).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "4" })).toBeInTheDocument()
    expect(screen.getByText("$99.00")).toBeInTheDocument()
  })

  it("shows an empty state", async () => {
    mockApi({
      "admin.me": me(["reports:read"]),
      "admin.reports.paymentMethods": () => ({ ...range, currencies: [] }),
    })
    renderApp("/home?embedded=1")

    expect(await screen.findByText("No paid payments in this period.")).toBeInTheDocument()
  })
})
