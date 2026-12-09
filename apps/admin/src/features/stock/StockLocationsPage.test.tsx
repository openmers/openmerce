import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const locations = [
  {
    publicId: "loc_1",
    name: "Istanbul Depot",
    city: "Istanbul",
    countryCode: "TR",
    active: true,
    pickupEnabled: true,
    channelPriority: 1,
  },
  {
    publicId: "loc_2",
    name: "Berlin Depot",
    city: "Berlin",
    countryCode: "DE",
    active: false,
    pickupEnabled: false,
    channelPriority: null,
  },
]

describe("StockLocationsPage", () => {
  it("lists locations", async () => {
    const api = mockApi({
      "admin.me": me(["stock:read", "stock:write"]),
      "admin.stock.locations.list": () => locations,
    })
    renderApp("/settings/stock?embedded=1")

    expect(await screen.findByRole("cell", { name: "Istanbul Depot" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "Berlin Depot" })).toBeInTheDocument()
    expect(screen.getByRole("cell", { name: "DE" })).toBeInTheDocument()
    expect(api.callsTo("admin.stock.locations.list")).toHaveLength(1)
  })

  it("creates a location with the contract fields", async () => {
    const api = mockApi({
      "admin.me": me(["stock:read", "stock:write"]),
      "admin.stock.locations.list": () => locations,
      "admin.stock.locations.create": () => ({ ok: true, publicId: "loc_3" }),
    })
    const user = userEvent.setup()
    renderApp("/settings/stock?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Create location" }))
    const dialog = await screen.findByRole("dialog", { hidden: true })
    await user.type(within(dialog).getByLabelText("Name"), "Ankara Depot")
    await user.type(within(dialog).getByLabelText("City"), "Ankara")
    await user.type(within(dialog).getByLabelText("Country code"), "tr")
    await user.click(within(dialog).getByRole("button", { name: "Create location" }))

    await waitFor(() =>
      expect(api.callsTo("admin.stock.locations.create")[0]?.input).toMatchObject({
        name: "Ankara Depot",
        city: "Ankara",
        countryCode: "TR",
        active: true,
        pickupEnabled: false,
      }),
    )
  })

  it("hides Create location without stock:write", async () => {
    mockApi({
      "admin.me": me(["stock:read"]),
      "admin.stock.locations.list": () => locations,
    })
    renderApp("/settings/stock?embedded=1")

    expect(await screen.findByRole("cell", { name: "Istanbul Depot" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Create location" })).not.toBeInTheDocument()
  })
})
