import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const order = {
  id: "ord_1",
  number: "1001",
  state: "placed",
  paymentStatus: "captured",
  fulfillmentStatus: "unfulfilled",
  currency: "USD",
  totalGross: 12_550,
  hasPersonalization: false,
  placedAt: 1_700_000_000_000,
  subtotalNet: 10_000,
  taxTotal: 2_050,
  discountTotal: 500,
  shippingTotal: 1_000,
  stockException: false,
  lines: [],
  payments: [],
  fulfillments: [],
}

type Note = {
  id: number
  body: string
  visibility: "internal" | "customer"
  pinned: boolean
  authorId: number
  authorName: string
  createdAt: number
  editedAt: number | null
  editable: boolean
}

describe("NotesSection", () => {
  it("lists existing notes and shows a newly added one", async () => {
    const notes: Note[] = [
      {
        id: 1,
        body: "First note",
        visibility: "internal",
        pinned: false,
        authorId: 7,
        authorName: "Ada",
        createdAt: 1_700_000_000_000,
        editedAt: null,
        editable: true,
      },
    ]
    const api = mockApi({
      "admin.me": me(["orders:read", "orders:write"]),
      "admin.orders.get": () => ({ order }),
      "admin.orders.notes.list": () => ({ items: notes }),
      "admin.orders.notes.add": (input) => {
        const body = (input as { body: string }).body
        const note: Note = {
          id: 2,
          body,
          visibility: "internal",
          pinned: false,
          authorId: 7,
          authorName: "Ada",
          createdAt: 1_700_000_100_000,
          editedAt: null,
          editable: true,
        }
        notes.push(note)
        return { note }
      },
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByText("First note")).toBeInTheDocument()
    await userEvent.type(screen.getByRole("textbox", { name: "New note" }), "Call customer")
    await userEvent.click(screen.getByRole("button", { name: "Add note" }))

    expect(await screen.findByText("Call customer")).toBeInTheDocument()
    expect(api.callsTo("admin.orders.notes.add")[0]?.input).toEqual({
      orderId: "ord_1",
      body: "Call customer",
    })
  })

  it("marks a customer checkout note and does not offer to edit it", async () => {
    mockApi({
      "admin.me": me(["orders:read", "orders:write"]),
      "admin.orders.get": () => ({ order }),
      "admin.orders.notes.list": () => ({
        items: [
          {
            id: 3,
            body: "Please leave at the door",
            visibility: "customer",
            pinned: false,
            authorId: 0,
            authorName: "Customer",
            createdAt: 1_700_000_200_000,
            editedAt: null,
            editable: false,
          },
        ],
      }),
    })
    renderApp("/orders/ord_1?embedded=1")

    expect(await screen.findByText("Please leave at the door")).toBeInTheDocument()
    expect(screen.getAllByText("Customer")).toHaveLength(2)
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument()
  })
})
