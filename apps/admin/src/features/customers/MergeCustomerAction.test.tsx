import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const customer = {
  id: "cus_1",
  email: "ada@example.com",
  firstName: "Ada",
  lastName: "Lovelace",
  phone: null,
  state: "active",
  createdAt: 1_700_000_000_000,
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

const profile = (id: string, email: string) => ({
  id,
  email,
  firstName: null,
  lastName: null,
  state: "active",
  emailVerified: true,
})

function preview(canMerge: boolean) {
  return {
    keep: profile("cus_2", "keep@example.com"),
    merge: profile("cus_1", "ada@example.com"),
    counts: {
      orders: 3,
      carts: 0,
      addresses: 1,
      groupMemberships: 0,
      tags: 1,
      notes: 0,
      consents: 0,
      channelLinks: 1,
    },
    conflicts: {
      duplicateTags: ["vip"],
      duplicateGroupMemberships: 0,
      addressesAfterMerge: canMerge ? 2 : 21,
      addressLimitExceeded: !canMerge,
      emailVerifiedDiffers: false,
      hiddenChannelOrders: 0,
    },
    canMerge,
    blockers: canMerge ? [] : ["ADDRESS_LIMIT_EXCEEDED"],
  }
}

function setup(permissions: string[], canMerge = true) {
  return mockApi({
    "admin.me": me(permissions),
    "admin.customers.get": () => ({ customer }),
    "admin.customers.notes.list": () => ({ items: [] }),
    "admin.customers.list": () => ({
      items: [
        {
          id: "cus_1",
          email: "ada@example.com",
          firstName: null,
          lastName: null,
          phone: null,
          state: "active",
          createdAt: 0,
        },
        {
          id: "cus_2",
          email: "keep@example.com",
          firstName: null,
          lastName: null,
          phone: null,
          state: "active",
          createdAt: 0,
        },
      ],
      nextCursor: null,
    }),
    "admin.customers.mergePreview": () => preview(canMerge),
    "admin.customers.merge": () => ({ ok: true, counts: preview(true).counts }),
  })
}

async function openPreview() {
  const user = userEvent.setup()
  renderApp("/customers/cus_1?embedded=1")
  await user.click(await screen.findByRole("button", { name: "Merge into another customer" }))
  await user.type(screen.getByRole("searchbox", { name: "Search the kept customer" }), "keep")
  await user.click(await screen.findByRole("button", { name: "keep@example.com" }))
  return user
}

describe("MergeCustomerAction", () => {
  it("is hidden without customers:write", async () => {
    setup(["customers:read"])
    renderApp("/customers/cus_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Ada Lovelace" })).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: "Merge into another customer" }),
    ).not.toBeInTheDocument()
  })

  it("previews and merges this customer into the kept one", async () => {
    const api = setup(["customers:read", "customers:write"])
    const user = await openPreview()

    expect(await screen.findByText("Keep: keep@example.com")).toBeInTheDocument()
    expect(screen.getByText("Duplicate tags: vip")).toBeInTheDocument()
    expect(screen.getByText(/group memberships: \d+/)).toBeInTheDocument()
    expect(api.callsTo("admin.customers.mergePreview")[0]?.input).toEqual({
      keepId: "cus_2",
      mergeId: "cus_1",
    })
    await user.click(screen.getByRole("button", { name: "Merge customers" }))

    await waitFor(() =>
      expect(api.callsTo("admin.customers.merge")[0]?.input).toEqual({
        keepId: "cus_2",
        mergeId: "cus_1",
      }),
    )
  })

  it("disables the confirm button when the preview has a blocker", async () => {
    const api = setup(["customers:read", "customers:write"], false)
    await openPreview()

    expect(await screen.findByText("Blocked: ADDRESS_LIMIT_EXCEEDED")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Merge customers" })).toBeDisabled()
    expect(api.callsTo("admin.customers.merge")).toHaveLength(0)
  })
})
