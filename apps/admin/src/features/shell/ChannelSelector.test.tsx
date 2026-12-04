import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { $channel, CHANNEL_STORAGE_KEY } from "../../lib/channel"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => {
  vi.unstubAllGlobals()
  $channel.set("")
})

const channels = () => [
  { id: "chn_main", code: "main", defaultCurrency: "USD", defaultLang: "en", isDefault: true },
  { id: "chn_eu", code: "eu", defaultCurrency: "EUR", defaultLang: "de", isDefault: false },
]

describe("ChannelSelector", () => {
  it("switches the channel, persists it and refetches lists with the new header", async () => {
    const api = mockApi({
      "admin.me": me(["products:read", "channels:read"]),
      "admin.channels.list": channels,
      "admin.products.list": () => ({ items: [], nextCursor: null }),
    })
    const fetchMock = vi.mocked(globalThis.fetch)
    const listHeaders = () =>
      fetchMock.mock.calls
        .filter(([url]) => String(url).includes("products/list"))
        .map(([, init]) => new Headers(init?.headers).get("x-openmers-channel"))
    const user = userEvent.setup()
    renderApp("/products")

    const trigger = await screen.findByRole("combobox", { name: "Channel" })
    await waitFor(() => expect(trigger).toBeEnabled())
    await user.click(trigger)
    await user.click(await screen.findByRole("option", { name: "eu (EUR)" }))

    expect($channel.get()).toBe("eu")
    expect(localStorage.getItem(CHANNEL_STORAGE_KEY)).toBe("eu")
    await waitFor(() => expect(listHeaders().at(-1)).toBe("eu"))
    expect(listHeaders()[0]).toBeNull()
    expect(api.callsTo("admin.products.list").length).toBeGreaterThan(1)
  })

  it("stays disabled without channels:read and does not call the list", async () => {
    const api = mockApi({ "admin.me": me(["products:read"]) })
    renderApp("/")

    expect(await screen.findByRole("combobox", { name: "Channel" })).toBeDisabled()
    expect(api.callsTo("admin.channels.list")).toHaveLength(0)
  })
})
