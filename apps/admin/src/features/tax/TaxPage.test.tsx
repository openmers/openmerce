import { toast } from "@openmers/ui"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => {
  vi.unstubAllGlobals()
  toast.dismiss()
})

const categories = () => ({
  items: [
    {
      code: "standard",
      name: "Standard",
      rates: [
        { zone: "TR", zoneId: "zon_tr", rateBp: 2000 },
        { zone: "FR", zoneId: "zon_fr", rateBp: 2000 },
      ],
    },
    {
      code: "reduced",
      name: "Reduced",
      rates: [
        { zone: "TR", zoneId: "zon_tr", rateBp: 1000 },
        { zone: "FR", zoneId: "zon_fr", rateBp: 1000 },
      ],
    },
  ],
  zones: [
    { id: "zon_fr", name: "FR" },
    { id: "zon_tr", name: "TR" },
  ],
})

const external = () => ({ enabled: false, configured: true })

const presets = () => ({
  reviewed: "2026-12",
  items: [
    {
      country: "TR",
      pricesIncludeTax: true,
      rates: [
        { code: "standard", rateBp: 2000 },
        { code: "reduced", rateBp: 1000 },
      ],
    },
    {
      country: "FR",
      pricesIncludeTax: true,
      rates: [
        { code: "standard", rateBp: 2000 },
        { code: "reduced", rateBp: 1000 },
        { code: "reduced_low", rateBp: 550 },
        { code: "super_reduced", rateBp: 210 },
      ],
    },
  ],
})

describe("Tax settings", () => {
  it("renders zone rates and applies the selected country preset", async () => {
    const api = mockApi({
      "admin.me": me(["settings:read", "settings:write"]),
      "admin.tax.categories.list": categories,
      "admin.tax.external.get": external,
      "admin.tax.presets.list": presets,
      "admin.tax.presets.use": () => ({ zone: "FR", created: 4, updated: 0, unchanged: 0 }),
    })
    const user = userEvent.setup()
    renderApp("/settings/tax?embedded=1")

    expect(
      await screen.findByRole("button", { name: /^Edit TR Standard rate,/ }),
    ).toHaveTextContent("20%")
    expect(screen.getByText(/Preset rates reviewed 2026-12/)).toBeInTheDocument()

    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled()
    await user.click(await screen.findByRole("combobox", { name: "Country preset" }))
    await user.click(await screen.findByRole("option", { name: "France" }))
    expect(screen.getByText(/Reduced low 5.5%/)).toBeInTheDocument()
    const applyButton = screen.getByRole("button", { name: "Apply" })
    expect(applyButton).toBeEnabled()
    await user.click(applyButton)

    await waitFor(() =>
      expect(api.callsTo("admin.tax.presets.use")[0]?.input).toEqual({ country: "FR" }),
    )
    expect(await screen.findByText(/4 created, 0 updated, 0 unchanged/)).toBeInTheDocument()
  })

  it("hides Apply without settings:write", async () => {
    mockApi({
      "admin.me": me(["settings:read"]),
      "admin.tax.categories.list": categories,
      "admin.tax.external.get": external,
      "admin.tax.presets.list": () => ({ reviewed: "2026-12", items: [] }),
    })
    renderApp("/settings/tax?embedded=1")

    expect(await screen.findByText(/reviewed 2026-12/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Apply" })).not.toBeInTheDocument()
  })

  it("saves a comma decimal and clears the cell rate", async () => {
    const api = mockApi({
      "admin.me": me(["settings:read", "settings:write"]),
      "admin.tax.categories.list": categories,
      "admin.tax.external.get": external,
      "admin.tax.presets.list": () => ({ reviewed: "2026-12", items: [] }),
      "admin.tax.rates.set": (input) => ({
        change: (input as { rateBp: number | null }).rateBp === null ? "deleted" : "updated",
      }),
    })
    const user = userEvent.setup()
    renderApp("/settings/tax?embedded=1")

    await user.click(await screen.findByRole("button", { name: /^Edit FR Standard rate,/ }))
    const input = await screen.findByLabelText("Rate (%)")
    await user.clear(input)
    await user.type(input, "5,5")
    await user.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() =>
      expect(api.callsTo("admin.tax.rates.set")[0]?.input).toEqual({
        zoneId: "zon_fr",
        categoryCode: "standard",
        rateBp: 550,
      }),
    )

    await user.click(await screen.findByRole("button", { name: /^Edit FR Standard rate,/ }))
    await user.click(await screen.findByRole("button", { name: "Clear rate" }))
    await waitFor(() =>
      expect(api.callsTo("admin.tax.rates.set")[1]?.input).toEqual({
        zoneId: "zon_fr",
        categoryCode: "standard",
        rateBp: null,
      }),
    )
  })

  it("shows plain rate text without settings:write", async () => {
    mockApi({
      "admin.me": me(["settings:read"]),
      "admin.tax.categories.list": categories,
      "admin.tax.external.get": external,
      "admin.tax.presets.list": () => ({ reviewed: "2026-12", items: [] }),
    })
    renderApp("/settings/tax?embedded=1")

    expect(await screen.findByText(/reviewed 2026-12/)).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: /^Edit FR Standard rate,/ }),
    ).not.toBeInTheDocument()
    expect(screen.getAllByRole("cell", { name: "20%" }).length).toBeGreaterThan(0)
  })
  it("saves the external tax toggle", async () => {
    const api = mockApi({
      "admin.me": me(["settings:read", "settings:write"]),
      "admin.tax.categories.list": categories,
      "admin.tax.external.get": external,
      "admin.tax.presets.list": () => ({ reviewed: "2026-12", items: [] }),
      "admin.tax.external.update": (input) => ({
        enabled: Boolean((input as { enabled: boolean }).enabled),
        configured: true,
      }),
    })
    const user = userEvent.setup()
    renderApp("/settings/tax?embedded=1")

    await user.click(await screen.findByRole("switch", { name: "Use external tax service" }))
    await user.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() =>
      expect(api.callsTo("admin.tax.external.update")[0]?.input).toEqual({ enabled: true }),
    )
  })
})
