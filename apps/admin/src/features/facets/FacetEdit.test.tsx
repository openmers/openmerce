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

const channels = () => [
  { id: "chn_main", code: "main", defaultCurrency: "USD", defaultLang: "en", isDefault: true },
  { id: "chn_other", code: "other", defaultCurrency: "EUR", defaultLang: "de", isDefault: false },
]

const detail = (overrides: Record<string, unknown> = {}) => ({
  code: "color",
  private: false,
  translations: [
    { lang: "en", name: "Color" },
    { lang: "fr", name: "Couleur" },
  ],
  channelIds: ["chn_main"],
  createdAt: 0,
  updatedAt: 0,
  values: [],
  ...overrides,
})

const WRITE = ["products:read", "products:write", "channels:read"]

describe("FacetCreate", () => {
  it("creates a facet with a name for every channel language", async () => {
    const api = mockApi({
      "admin.me": me(WRITE),
      "admin.channels.list": channels,
      "admin.facets.create": () => ({ ok: true, code: "color" }),
      "admin.facets.get": () => detail(),
    })
    const user = userEvent.setup()
    renderApp("/settings/facets/new?embedded=1")

    await user.type(await screen.findByLabelText("Code"), "color")
    await user.type(await screen.findByLabelText("Name (en)"), "Color")
    await user.type(await screen.findByLabelText("Name (de)"), "Farbe")
    await user.click(screen.getByLabelText("Private"))
    await user.click(screen.getByRole("button", { name: "Create" }))

    await waitFor(() => expect(api.callsTo("admin.facets.create")).toHaveLength(1))
    expect(api.callsTo("admin.facets.create")[0]?.input).toEqual({
      code: "color",
      private: true,
      translations: [
        { lang: "en", name: "Color" },
        { lang: "de", name: "Farbe" },
      ],
    })
  })
})

describe("FacetEdit", () => {
  it("sends every stored language back on save", async () => {
    const api = mockApi({
      "admin.me": me(WRITE),
      "admin.channels.list": channels,
      "admin.facets.get": () => detail(),
      "admin.facets.update": () => ({ ok: true, code: "color" }),
    })
    const user = userEvent.setup()
    renderApp("/settings/facets/color?embedded=1")

    const name = await screen.findByLabelText("Name (en)")
    await user.clear(name)
    await user.type(name, "Colour")
    await user.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => expect(api.callsTo("admin.facets.update")).toHaveLength(1))
    expect(api.callsTo("admin.facets.update")[0]?.input).toEqual({
      code: "color",
      patch: {
        code: "color",
        private: false,
        translations: [
          { lang: "en", name: "Colour" },
          { lang: "fr", name: "Couleur" },
        ],
      },
    })
    expect(api.callsTo("admin.facets.setChannels")).toHaveLength(0)
  })

  it("replaces the channel set only when it changed", async () => {
    const api = mockApi({
      "admin.me": me(WRITE),
      "admin.channels.list": channels,
      "admin.facets.get": () => detail(),
      "admin.facets.update": () => ({ ok: true, code: "color" }),
      "admin.facets.setChannels": () => ({
        ok: true,
        code: "color",
        channelIds: ["chn_main", "chn_other"],
      }),
    })
    const user = userEvent.setup()
    renderApp("/settings/facets/color?embedded=1")

    await screen.findByLabelText("Name (en)")
    await user.click(await screen.findByRole("checkbox", { name: "other" }))
    await user.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => expect(api.callsTo("admin.facets.setChannels")).toHaveLength(1))
    expect(api.callsTo("admin.facets.setChannels")[0]?.input).toEqual({
      code: "color",
      channelIds: ["chn_main", "chn_other"],
    })
  })

  it("hides write controls without products:write", async () => {
    mockApi({
      "admin.me": me(["products:read"]),
      "admin.facets.get": () => detail(),
    })
    renderApp("/settings/facets/color?embedded=1")

    expect(await screen.findByLabelText("Code")).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Add value" })).not.toBeInTheDocument()
  })
})
