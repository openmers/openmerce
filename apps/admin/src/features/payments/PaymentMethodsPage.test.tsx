import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"
import { PAYMENT_METHODS_PAGE_SIZE } from "./PaymentMethodsPage"

afterEach(() => vi.unstubAllGlobals())

const method = (n: number) => ({
  code: `pm_${n}`,
  name: `Method ${n}`,
  position: n,
  handlerCode: "bankTransfer",
  handlerArgs: { accountName: "Ada", iban: "TR000000000000000000000000" },
  checkerCode: null,
  checkerArgs: null,
  enabled: n !== 2,
  createdAt: 0,
  updatedAt: 1_700_000_000_000,
})

const detail = (code: string) => ({
  ...method(Number(code.split("_")[1] ?? 1)),
  code,
  channelIds: ["chn_main"],
})

function list(input: unknown) {
  const { cursor } = input as { cursor?: string }
  if (cursor === "c2") return { items: [method(99)], nextCursor: null }
  const items = Array.from({ length: PAYMENT_METHODS_PAGE_SIZE }, (_, index) => method(index + 1))
  return { items, nextCursor: "c2" }
}

function handlers(permissions: string[]) {
  return {
    "admin.me": me(permissions),
    "admin.paymentMethods.list": list,
    "admin.paymentMethods.get": (input: unknown) => detail((input as { code: string }).code),
    "admin.channels.list": () => [
      { id: "chn_main", code: "main", defaultCurrency: "USD", defaultLang: "en", isDefault: true },
    ],
  }
}

describe("PaymentMethodsPage", () => {
  it("renders rows with handler, enabled, position and channels, and pages with the cursor", async () => {
    const api = mockApi(handlers(["settings:read", "channels:read"]))
    const user = userEvent.setup()
    renderApp("/settings/payments?embedded=1")

    expect(await screen.findByRole("cell", { name: "Method 1" })).toBeInTheDocument()
    expect(api.callsTo("admin.paymentMethods.list")[0]?.input).toEqual({
      limit: PAYMENT_METHODS_PAGE_SIZE,
    })
    expect((await screen.findAllByText("Bank transfer")).length).toBeGreaterThan(0)
    expect((await screen.findAllByText("Enabled")).length).toBeGreaterThan(0)
    expect((await screen.findAllByText("Disabled")).length).toBeGreaterThan(0)
    expect((await screen.findAllByText("main")).length).toBeGreaterThan(0)
    expect((await screen.findAllByText("pm_1")).length).toBeGreaterThan(0)

    await user.click(screen.getByRole("button", { name: "Next" }))
    expect(await screen.findByRole("cell", { name: "Method 99" })).toBeInTheDocument()
    expect(api.callsTo("admin.paymentMethods.list")[1]?.input).toEqual({
      cursor: "c2",
      limit: PAYMENT_METHODS_PAGE_SIZE,
    })
  })

  it("hides the create action without settings:write", async () => {
    mockApi(handlers(["settings:read"]))
    renderApp("/settings/payments?embedded=1")

    expect(await screen.findByRole("cell", { name: "Method 1" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "New payment method" })).not.toBeInTheDocument()
  })

  it("shows the create action with settings:write", async () => {
    mockApi(handlers(["settings:read", "settings:write"]))
    renderApp("/settings/payments?embedded=1")

    expect(await screen.findByRole("button", { name: "New payment method" })).toBeInTheDocument()
  })
})
