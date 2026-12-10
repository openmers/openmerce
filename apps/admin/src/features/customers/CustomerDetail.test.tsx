import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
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
  emailBouncedAt: null,
  groups: ["VIP"],
  tags: ["vip"],
  addressCount: 2,
  defaultAddressCount: 1,
  orderCount: 3,
  paidTotal: 12_500,
  currency: "USD",
  lastOrders: [
    { id: "ord_1", number: "1001", placedAt: 1_700_000_000_000, state: "paid", totalGross: 12_500 },
  ],
  deletionRequestedAt: null,
  legalHold: false,
}

function base(
  permissions: string[],
  profile: Record<string, unknown> = customer,
  extra: Record<string, (input: unknown) => unknown> = {},
) {
  return mockApi({
    "admin.me": me(permissions),
    "admin.customers.get": () => ({ customer: profile }),
    "admin.customers.notes.list": () => ({ items: [] }),
    ...extra,
  })
}

const WRITE = ["customers:read", "customers:write"]

describe("CustomerDetail", () => {
  it("renders the profile and links the last orders to the order page", async () => {
    const api = base(["customers:read"])
    renderApp("/customers/cus_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Ada Lovelace" })).toBeInTheDocument()
    expect(screen.getByText("ada@example.com")).toBeInTheDocument()
    expect(screen.getByText("VIP")).toBeInTheDocument()
    expect(screen.getAllByText("$125.00").length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole("link", { name: "1001" })).toBeInTheDocument()
    expect(api.callsTo("admin.customers.get")[0]?.input).toEqual({ id: "cus_1" })
  })

  it("hides the anonymize button without customers:write", async () => {
    base(["customers:read"])
    renderApp("/customers/cus_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Ada Lovelace" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Anonymize customer" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Disable account" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Add tag" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Add note" })).not.toBeInTheDocument()
  })

  it("hides the anonymize button when the customer is already anonymized", async () => {
    base(WRITE, { ...customer, state: "anonymized" })
    renderApp("/customers/cus_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Ada Lovelace" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Anonymize customer" })).not.toBeInTheDocument()
  })

  it("shows the deletion request and toggles the legal hold", async () => {
    const api = base(
      WRITE,
      { ...customer, deletionRequestedAt: 1_700_000_000_000 },
      { "admin.customers.setLegalHold": () => ({ ok: true, changed: true }) },
    )
    const user = userEvent.setup()
    renderApp("/customers/cus_1?embedded=1")

    expect(await screen.findByText(/Deletion requested on/)).toBeInTheDocument()
    await user.click(screen.getByRole("switch", { name: "Legal hold" }))

    await waitFor(() =>
      expect(api.callsTo("admin.customers.setLegalHold")[0]?.input).toEqual({
        id: "cus_1",
        on: true,
      }),
    )
  })

  it("disables the account after confirming the dialog", async () => {
    const api = base(WRITE, customer, {
      "admin.customers.disable": () => ({ ok: true, changed: true }),
    })
    const user = userEvent.setup()
    renderApp("/customers/cus_1?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Disable account" }))
    await user.click(await screen.findByRole("button", { name: "Disable" }))

    await waitFor(() =>
      expect(api.callsTo("admin.customers.disable")[0]?.input).toEqual({ id: "cus_1" }),
    )
  })

  it("enables a disabled account after confirming the dialog", async () => {
    const api = base(
      WRITE,
      { ...customer, state: "disabled" },
      {
        "admin.customers.enable": () => ({ ok: true, changed: true }),
      },
    )
    const user = userEvent.setup()
    renderApp("/customers/cus_1?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Enable account" }))
    await user.click(await screen.findByRole("button", { name: "Enable" }))

    await waitFor(() =>
      expect(api.callsTo("admin.customers.enable")[0]?.input).toEqual({ id: "cus_1" }),
    )
  })

  it("calls the anonymize API after confirming the dialog", async () => {
    const api = base(WRITE)
    const user = userEvent.setup()
    renderApp("/customers/cus_1?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Anonymize customer" }))
    await user.click(await screen.findByRole("button", { name: "Anonymize" }))

    await waitFor(() =>
      expect(api.callsTo("admin.customers.anonymize")[0]?.input).toEqual({ id: "cus_1" }),
    )
  })

  it("shows a readable message when the customer is under legal hold", async () => {
    const api = mockApi({
      "admin.me": me(WRITE),
      "admin.customers.get": () => ({ customer }),
      "admin.customers.anonymize": () => {
        throw new ApiFail("LEGAL_HOLD", 409)
      },
    })
    const user = userEvent.setup()
    renderApp("/customers/cus_1?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Anonymize customer" }))
    await user.click(await screen.findByRole("button", { name: "Anonymize" }))

    expect(await screen.findByText("Customer is under legal hold")).toBeInTheDocument()
    expect(api.callsTo("admin.customers.anonymize")).toHaveLength(1)
  })

  it("shows the mail bounced badge and clears the mark after confirming", async () => {
    const api = base(
      WRITE,
      { ...customer, emailBouncedAt: 1_700_000_000_000 },
      { "admin.customers.clearBounce": () => ({ ok: true, changed: true }) },
    )
    const user = userEvent.setup()
    renderApp("/customers/cus_1?embedded=1")

    expect(await screen.findByText("Mail bounced")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Clear bounce mark" }))
    await user.click(await screen.findByRole("button", { name: "Clear bounce" }))

    await waitFor(() =>
      expect(api.callsTo("admin.customers.clearBounce")[0]?.input).toEqual({ id: "cus_1" }),
    )
  })

  it("keeps the bounce badge but hides clearing without customers:write", async () => {
    base(["customers:read"], { ...customer, emailBouncedAt: 1_700_000_000_000 })
    renderApp("/customers/cus_1?embedded=1")

    expect(await screen.findByText("Mail bounced")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Clear bounce mark" })).not.toBeInTheDocument()
  })

  it("adds and removes tags with customers:write", async () => {
    const api = base(WRITE, customer, {
      "admin.customers.tags.add": () => ({ ok: true, added: true }),
      "admin.customers.tags.remove": () => ({ ok: true, removed: true }),
    })
    const user = userEvent.setup()
    renderApp("/customers/cus_1?embedded=1")

    expect(await screen.findByText("vip")).toBeInTheDocument()
    await user.type(screen.getByRole("textbox", { name: "New tag" }), "wholesale")
    await user.click(screen.getByRole("button", { name: "Add tag" }))
    await waitFor(() =>
      expect(api.callsTo("admin.customers.tags.add")[0]?.input).toEqual({
        customerId: "cus_1",
        tag: "wholesale",
      }),
    )

    await user.click(await screen.findByRole("button", { name: "Remove tag vip" }))
    await waitFor(() =>
      expect(api.callsTo("admin.customers.tags.remove")[0]?.input).toEqual({
        customerId: "cus_1",
        tag: "vip",
      }),
    )
  })

  it("lists and adds customer notes", async () => {
    const first = {
      id: 1,
      body: "First note",
      pinned: false,
      authorId: 7,
      authorName: "Ada",
      createdAt: 1_700_000_000_000,
      editedAt: null,
      editable: true,
    }
    const notes = [first]
    const api = base(WRITE, customer, {
      "admin.customers.notes.list": () => ({ items: notes }),
      "admin.customers.notes.add": (input) => {
        const note = { ...first, id: 2, body: (input as { body: string }).body }
        notes.push(note)
        return { note }
      },
    })
    const user = userEvent.setup()
    renderApp("/customers/cus_1?embedded=1")

    expect(await screen.findByText("First note")).toBeInTheDocument()
    await user.type(screen.getByRole("textbox", { name: "New note" }), "Call customer")
    await user.click(screen.getByRole("button", { name: "Add note" }))

    expect(await screen.findByText("Call customer")).toBeInTheDocument()
    expect(api.callsTo("admin.customers.notes.add")[0]?.input).toEqual({
      customerId: "cus_1",
      body: "Call customer",
    })
  })
})
