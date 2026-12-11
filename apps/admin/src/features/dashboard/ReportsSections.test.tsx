import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const range = { from: "2026-12-01", to: "2026-12-07" }

describe("Dashboard report sections", () => {
  it("renders low-stock variants and top customers per currency", async () => {
    mockApi({
      "admin.me": me(["reports:read"]),
      "admin.reports.lowStock": () => ({
        threshold: 5,
        items: [
          {
            variantPublicId: "var_1",
            productName: "Aurora Mug",
            variantName: "Ceramic / 350 ml",
            sku: "MUG-1",
            available: 2,
          },
        ],
      }),
      "admin.reports.topCustomers": () => ({
        ...range,
        currencies: [
          {
            currency: "USD",
            items: [
              {
                customerPublicId: "cus_1",
                displayName: "Ada Lovelace",
                orderCount: 3,
                total: 12500,
              },
            ],
          },
        ],
      }),
    })
    renderApp("/home?embedded=1")

    expect(await screen.findByRole("heading", { name: "Low stock" })).toBeInTheDocument()
    expect(await screen.findByText("Aurora Mug")).toBeInTheDocument()
    expect(screen.getByText("Ceramic / 350 ml")).toBeInTheDocument()
    expect(screen.getByText("MUG-1")).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "2" })).toBeInTheDocument()

    expect(await screen.findByRole("heading", { name: "Top customers" })).toBeInTheDocument()
    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "3" })).toBeInTheDocument()
    expect(screen.getByText("$125.00")).toBeInTheDocument()
  })

  it("shows empty states when there is nothing to report", async () => {
    mockApi({
      "admin.me": me(["reports:read"]),
      "admin.reports.lowStock": () => ({ threshold: 5, items: [] }),
      "admin.reports.topCustomers": () => ({ ...range, currencies: [] }),
    })
    renderApp("/home?embedded=1")

    expect(await screen.findByText("No low-stock variants.")).toBeInTheDocument()
    expect(await screen.findByText("No paid orders in this period.")).toBeInTheDocument()
  })

  it("shows the API error message when a report fails", async () => {
    mockApi({
      "admin.me": me(["reports:read"]),
      "admin.reports.lowStock": () => {
        throw new ApiFail("FORBIDDEN", 403, "Forbidden")
      },
      "admin.reports.topCustomers": () => ({ ...range, currencies: [] }),
    })
    renderApp("/home?embedded=1")

    expect(
      await screen.findByText("You do not have permission for this action."),
    ).toBeInTheDocument()
    expect(screen.queryByText("No low-stock variants.")).not.toBeInTheDocument()
  })
})
