import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"
import { SHIPPING_METHODS_PAGE_SIZE } from "./ShippingMethodsPage"

afterEach(() => vi.unstubAllGlobals())

const method = (n: number) => ({
  publicId: `shm_${n}`,
  name: `Method ${n}`,
  zoneId: n === 2 ? null : "zon_eu",
  checkerCode: null,
  checkerArgs: null,
  calculatorCode: "flat",
  calculatorArgs: { amount: 500 },
  taxCategoryCode: "standard",
  pickupLocationId: null,
  createdAt: 0,
  updatedAt: 1_700_000_000_000,
})

const detail = (publicId: string) => ({
  ...method(Number(publicId.split("_")[1] ?? 1)),
  publicId,
  channelIds: ["chn_main"],
})

function list(input: unknown) {
  const { cursor } = input as { cursor?: string }
  if (cursor === "c2") return { items: [method(99)], nextCursor: null }
  const items = Array.from({ length: SHIPPING_METHODS_PAGE_SIZE }, (_, index) => method(index + 1))
  return { items, nextCursor: "c2" }
}

function handlers(permissions: string[]) {
  return {
    "admin.me": me(permissions),
    "admin.shippingMethods.list": list,
    "admin.shippingMethods.get": (input: unknown) =>
      detail((input as { publicId: string }).publicId),
    "admin.tax.categories.list": () => ({
      items: [{ code: "standard", name: "Standard", rates: [] }],
      zones: [{ id: "zon_eu", name: "Europe" }],
    }),
  }
}

describe("ShippingMethodsPage", () => {
  it("renders rows with calculator, zone and channels, and pages with the cursor", async () => {
    const api = mockApi(handlers(["settings:read", "channels:read", "products:read"]))
    const user = userEvent.setup()
    renderApp("/settings/shipping?embedded=1")

    expect(await screen.findByRole("cell", { name: "Method 1" })).toBeInTheDocument()
    expect(api.callsTo("admin.shippingMethods.list")[0]?.input).toEqual({
      limit: SHIPPING_METHODS_PAGE_SIZE,
    })
    expect((await screen.findAllByText("Flat fee")).length).toBeGreaterThan(0)
    expect((await screen.findAllByText("Europe")).length).toBeGreaterThan(0)
    expect(await screen.findByText("Everywhere")).toBeInTheDocument()
    expect((await screen.findAllByText("chn_main")).length).toBeGreaterThan(0)

    await user.click(screen.getByRole("button", { name: "Next" }))
    expect(await screen.findByRole("cell", { name: "Method 99" })).toBeInTheDocument()
    expect(api.callsTo("admin.shippingMethods.list")[1]?.input).toEqual({
      cursor: "c2",
      limit: SHIPPING_METHODS_PAGE_SIZE,
    })
  })

  it("hides the create action without settings:write", async () => {
    mockApi(handlers(["settings:read"]))
    renderApp("/settings/shipping?embedded=1")

    expect(await screen.findByRole("cell", { name: "Method 1" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "New shipping method" })).not.toBeInTheDocument()
  })

  it("shows the create action with settings:write", async () => {
    mockApi(handlers(["settings:read", "settings:write"]))
    renderApp("/settings/shipping?embedded=1")

    expect(await screen.findByRole("button", { name: "New shipping method" })).toBeInTheDocument()
  })
})
