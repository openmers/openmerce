import { toast } from "@openmers/ui"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { $channel } from "../../lib/channel"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => {
  vi.unstubAllGlobals()
  toast.dismiss()
  $channel.set("")
})

const method = () => ({
  publicId: "shm_1",
  name: "Express",
  zoneId: null,
  checkerCode: null,
  checkerArgs: null,
  calculatorCode: "flat",
  calculatorArgs: { amount: 500 },
  taxCategoryCode: "standard",
  pickupLocationId: null,
  channelIds: ["chn_main"],
  createdAt: 0,
  updatedAt: 0,
})

const channels = () => [
  { id: "chn_main", code: "main", defaultCurrency: "USD", defaultLang: "en", isDefault: true },
  {
    id: "chn_other",
    code: "other",
    defaultCurrency: "EUR",
    defaultLang: "de",
    isDefault: false,
  },
]

const WRITE = ["settings:read", "settings:write", "channels:read"]
const OPTIONS_WARNING =
  "Could not load zones, tax categories or pickup locations; enter the values by hand."
const fail = () => {
  throw new ApiFail("INTERNAL", 500)
}

function openCreate(handlers: Record<string, (input: unknown) => unknown>) {
  const api = mockApi({
    "admin.me": me(WRITE),
    "admin.channels.list": channels,
    ...handlers,
  })
  renderApp("/settings/shipping/new?embedded=1")
  return { api, user: userEvent.setup() }
}

function openEdit(permissions: string[], handlers: Record<string, (input: unknown) => unknown>) {
  const api = mockApi({
    "admin.me": me(permissions),
    "admin.channels.list": channels,
    ...handlers,
  })
  renderApp("/settings/shipping/shm_1?embedded=1")
  return { api, user: userEvent.setup() }
}

describe("ShippingMethodCreate", () => {
  it("submits the calculator args and assigns the selected channel", async () => {
    const { api, user } = openCreate({
      "admin.shippingMethods.create": () => ({ ok: true, publicId: "shm_new" }),
      "admin.shippingMethods.setChannels": () => ({
        ok: true,
        publicId: "shm_new",
        channelIds: [],
      }),
      "admin.shippingMethods.get": () => ({ ...method(), publicId: "shm_new" }),
    })

    await user.type(await screen.findByLabelText("Name"), "Welcome")
    await user.type(await screen.findByLabelText("Amount (minor units)"), "700")
    const main = await screen.findByRole("checkbox", { name: "main" })
    await waitFor(() => expect(main).toBeChecked())
    await user.click(screen.getByRole("checkbox", { name: "other" }))
    await user.click(screen.getByRole("button", { name: "Create" }))

    await waitFor(() => expect(api.callsTo("admin.shippingMethods.create")).toHaveLength(1))
    const input = api.callsTo("admin.shippingMethods.create")[0]?.input
    expect(input).toMatchObject({
      name: "Welcome",
      calculatorCode: "flat",
      calculatorArgs: { amount: 700 },
      taxCategoryCode: "standard",
      zoneId: null,
      pickupLocationId: null,
    })
    expect(input).not.toHaveProperty("checkerCode")
    await waitFor(() =>
      expect(api.callsTo("admin.shippingMethods.setChannels")[0]?.input).toEqual({
        publicId: "shm_new",
        channelIds: ["chn_main", "chn_other"],
      }),
    )
  })

  it("ticks the active channel by default and keeps the API link", async () => {
    $channel.set("main")
    const { api, user } = openCreate({
      "admin.shippingMethods.create": () => ({ ok: true, publicId: "shm_new" }),
      "admin.shippingMethods.setChannels": () => ({
        ok: true,
        publicId: "shm_new",
        channelIds: ["chn_main"],
      }),
      "admin.shippingMethods.get": () => ({ ...method(), publicId: "shm_new" }),
    })

    const main = await screen.findByRole("checkbox", { name: "main" })
    await waitFor(() => expect(main).toBeChecked())
    await user.type(await screen.findByLabelText("Name"), "Default")
    await user.type(await screen.findByLabelText("Amount (minor units)"), "300")
    await user.click(screen.getByRole("button", { name: "Create" }))

    await waitFor(() => expect(api.callsTo("admin.shippingMethods.get")).not.toHaveLength(0))
    expect(api.callsTo("admin.shippingMethods.setChannels")).toHaveLength(0)
  })

  it("warns when the tax options fail to load", async () => {
    mockApi({
      "admin.me": me([...WRITE, "products:read"]),
      "admin.channels.list": channels,
      "admin.tax.categories.list": fail,
    })
    renderApp("/settings/shipping/new?embedded=1")

    expect(await screen.findByText(OPTIONS_WARNING)).toBeInTheDocument()
    expect(screen.getByLabelText("Name")).toBeInTheDocument()
  })
})

describe("ShippingMethodEdit", () => {
  it("saves the patch without checker fields and replaces the channel set", async () => {
    const { api, user } = openEdit(WRITE, {
      "admin.shippingMethods.get": () => method(),
      "admin.shippingMethods.update": () => ({ ok: true, publicId: "shm_1" }),
      "admin.shippingMethods.setChannels": () => ({
        ok: true,
        publicId: "shm_1",
        channelIds: ["chn_main", "chn_other"],
      }),
    })

    const amount = await screen.findByLabelText("Amount (minor units)")
    await user.clear(amount)
    await user.type(amount, "900")
    await user.click(await screen.findByRole("checkbox", { name: "other" }))
    await user.click(screen.getByRole("button", { name: "Save" }))

    expect(await screen.findByText("Shipping method saved")).toBeInTheDocument()
    const input = api.callsTo("admin.shippingMethods.update")[0]?.input as {
      publicId: string
      patch: Record<string, unknown>
    }
    expect(input).toMatchObject({
      publicId: "shm_1",
      patch: {
        name: "Express",
        calculatorCode: "flat",
        calculatorArgs: { amount: 900 },
        taxCategoryCode: "standard",
        zoneId: null,
        pickupLocationId: null,
      },
    })
    expect(input.patch).not.toHaveProperty("checkerCode")
    expect(input.patch).not.toHaveProperty("checkerArgs")
    expect(api.callsTo("admin.shippingMethods.setChannels")[0]?.input).toEqual({
      publicId: "shm_1",
      channelIds: ["chn_main", "chn_other"],
    })
  })

  it("does not call setChannels when the channel set is unchanged", async () => {
    const { api, user } = openEdit(WRITE, {
      "admin.shippingMethods.get": () => method(),
      "admin.shippingMethods.update": () => ({ ok: true, publicId: "shm_1" }),
    })

    await user.click(await screen.findByRole("button", { name: "Save" }))
    expect(await screen.findByText("Shipping method saved")).toBeInTheDocument()
    expect(api.callsTo("admin.shippingMethods.setChannels")).toHaveLength(0)
  })

  it("hides write controls without settings:write", async () => {
    openEdit(["settings:read"], { "admin.shippingMethods.get": () => method() })

    expect(await screen.findByLabelText("Name")).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument()
  })

  it("warns when the pickup locations fail to load", async () => {
    openEdit([...WRITE, "stock:read"], {
      "admin.shippingMethods.get": () => method(),
      "admin.stock.locations.list": fail,
    })

    expect(await screen.findByText(OPTIONS_WARNING)).toBeInTheDocument()
  })
})
