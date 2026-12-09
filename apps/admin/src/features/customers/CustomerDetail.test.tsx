import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const customer = {
  id: "cus_1",
  email: "ada@example.com",
  firstName: "Ada",
  lastName: "Lovelace",
  phone: "+15550001",
  state: "active",
  createdAt: 1_700_000_000_000,
  groups: ["VIP"],
  addressCount: 2,
  defaultAddressCount: 1,
  orderCount: 3,
  paidTotal: 12_500,
  currency: "USD",
  lastOrders: [
    { id: "ord_1", number: "1001", placedAt: 1_700_000_000_000, state: "paid", totalGross: 12_500 },
  ],
}

describe("CustomerDetail", () => {
  it("renders the profile and links the last orders to the order page", async () => {
    const api = mockApi({
      "admin.me": me(["customers:read"]),
      "admin.customers.get": () => ({ customer }),
    })
    renderApp("/customers/cus_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Ada Lovelace" })).toBeInTheDocument()
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(screen.getByText("VIP")).toBeInTheDocument()
    expect(screen.getAllByText("$125.00").length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole("link", { name: "1001" })).toBeInTheDocument()
    expect(api.callsTo("admin.customers.get")[0]?.input).toEqual({ id: "cus_1" })
  })
})
