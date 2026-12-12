import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

describe("ReturnsPage", () => {
  it("lists returns with readable labels, pages and filters by state", async () => {
    const api = mockApi({
      "admin.me": me(["orders:read"]),
      "admin.returns.list": () => ({
        items: [
          {
            id: "ret_1",
            orderId: "ord_1",
            orderNumber: "1001",
            state: "requested",
            kind: "withdrawal",
            createdAt: 0,
            noticeAt: null,
            rejectionReason: null,
          },
        ],
        nextCursor: "c2",
      }),
    })
    const user = userEvent.setup()
    renderApp("/returns?embedded=1")
    expect(await screen.findByRole("link", { name: "1001" })).toHaveAttribute(
      "href",
      expect.stringContaining("/orders/ord_1"),
    )
    expect(screen.getByRole("cell", { name: "Withdrawal" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "Requested" })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Next" }))
    await waitFor(() =>
      expect(api.callsTo("admin.returns.list").at(-1)?.input).toMatchObject({ cursor: "c2" }),
    )

    await user.click(screen.getByRole("combobox", { name: "Status filter" }))
    await user.click(await screen.findByRole("option", { name: "Approved" }))
    await waitFor(() =>
      expect(api.callsTo("admin.returns.list").at(-1)?.input).toEqual({
        limit: 20,
        state: "approved",
      }),
    )
  })

  it("renders a rejected return with no reason and no notice date", async () => {
    mockApi({
      "admin.me": me(["orders:read"]),
      "admin.returns.list": () => ({
        items: [
          {
            id: "ret_2",
            orderId: "ord_2",
            orderNumber: "1002",
            state: "rejected",
            kind: "return",
            createdAt: 1_700_000_000_000,
            noticeAt: null,
            rejectionReason: null,
          },
        ],
        nextCursor: null,
      }),
    })
    renderApp("/returns?embedded=1")

    expect(await screen.findByRole("link", { name: "1002" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "Rejected" })).toBeInTheDocument()
  })
})
