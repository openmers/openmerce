import { screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const customer = {
  id: "cus_2",
  email: "guest@example.com",
  firstName: null,
  lastName: null,
  phone: null,
  state: "active",
  createdAt: 1_700_000_000_000,
  emailBouncedAt: null,
  groups: [],
  tags: [],
  addressCount: 0,
  defaultAddressCount: 0,
  orderCount: 0,
  paidTotal: 0,
  currency: "USD",
  lastOrders: [],
  deletionRequestedAt: null,
  legalHold: false,
}

describe("CustomerDetail with empty fields", () => {
  it("falls back to the email when names are null and shows dashes for missing values", async () => {
    mockApi({
      "admin.me": me(["customers:read", "customers:write"]),
      "admin.customers.get": () => ({ customer }),
      "admin.customers.notes.list": () => ({ items: [] }),
    })
    renderApp("/customers/cus_2?embedded=1")

    expect(await screen.findByRole("heading", { name: "guest@example.com" })).toBeInTheDocument()
    // phone and groups
    expect(screen.getAllByText("-")).toHaveLength(2)
    expect(screen.getByRole("button", { name: "Anonymize customer" })).toBeInTheDocument()
  })

  it("renders an anonymized customer whose email and names were erased", async () => {
    mockApi({
      "admin.me": me(["customers:read"]),
      "admin.customers.get": () => ({
        customer: { ...customer, state: "anonymized", email: "anon-cus_2@invalid" },
      }),
      "admin.customers.notes.list": () => ({ items: [] }),
    })
    renderApp("/customers/cus_2?embedded=1")

    expect(await screen.findByRole("heading", { name: "anon-cus_2@invalid" })).toBeInTheDocument()
  })
})
