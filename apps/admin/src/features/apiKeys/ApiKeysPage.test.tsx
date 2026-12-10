import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const keys = () => [
  {
    publicId: "key_1",
    name: "Deploy bot",
    keyPrefix: "om_live_ab",
    permissions: ["products:read"],
    channelIds: null,
    lastUsedAt: null,
    expiresAt: null,
    revokedAt: null,
    createdAt: 0,
  },
  {
    publicId: "key_2",
    name: "Old sync",
    keyPrefix: "om_live_cd",
    permissions: ["products:read", "products:write"],
    channelIds: ["chn_main"],
    lastUsedAt: 0,
    expiresAt: null,
    revokedAt: 0,
    createdAt: 0,
  },
]

const channels = () => [
  { id: "chn_main", code: "main", defaultCurrency: "USD", defaultLang: "en", isDefault: true },
]

function handlers(permissions: string[]) {
  return {
    "admin.me": me(permissions),
    "admin.apiKeys.list": keys,
    "admin.channels.list": channels,
  }
}

describe("ApiKeysPage", () => {
  it("lists keys with prefix, channels and status", async () => {
    const expired = {
      ...keys()[0],
      publicId: "key_9",
      name: "Expired bot",
      keyPrefix: "om_live_ef",
      expiresAt: 1,
    }
    mockApi({ ...handlers(["apiKeys:read"]), "admin.apiKeys.list": () => [...keys(), expired] })
    renderApp("/settings/api-keys?embedded=1")

    expect(await screen.findByRole("cell", { name: "Deploy bot" })).toBeInTheDocument()
    expect(await screen.findByRole("cell", { name: "om_live_ab" })).toBeInTheDocument()
    expect(screen.getAllByText("All channels").length).toBeGreaterThan(0)
    expect(await screen.findByText("Active")).toBeInTheDocument()
    expect(await screen.findByText("Revoked")).toBeInTheDocument()
    expect(await screen.findByText("Expired")).toBeInTheDocument()
  })

  it("hides create and revoke without apiKeys:write", async () => {
    mockApi(handlers(["apiKeys:read"]))
    renderApp("/settings/api-keys?embedded=1")

    expect(await screen.findByRole("cell", { name: "Deploy bot" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Create API key" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Revoke" })).not.toBeInTheDocument()
  })

  it("shows the new key once and forgets it after closing", async () => {
    const api = mockApi({
      ...handlers(["apiKeys:read", "apiKeys:write", "products:read", "channels:read"]),
      "admin.apiKeys.create": () => ({
        ok: true,
        publicId: "key_3",
        key: "om_live_secret_value",
        keyPrefix: "om_live_se",
      }),
    })
    const user = userEvent.setup()
    renderApp("/settings/api-keys?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Create API key" }))
    await user.type(await screen.findByLabelText("Name"), "Deploy bot")
    await user.click(await screen.findByRole("checkbox", { name: "products:read" }))
    await user.click(screen.getByRole("button", { name: "Create key" }))

    await waitFor(() => expect(api.callsTo("admin.apiKeys.create")).toHaveLength(1))
    expect(api.callsTo("admin.apiKeys.create")[0]?.input).toEqual({
      name: "Deploy bot",
      permissions: ["products:read"],
    })
    expect(await screen.findByDisplayValue("om_live_secret_value")).toBeInTheDocument()
    expect(screen.getByText("This key is shown only once. Copy it now.")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Done" }))
    expect(screen.queryByDisplayValue("om_live_secret_value")).not.toBeInTheDocument()
  })

  it("sends the chosen expiry date as the end of that day", async () => {
    const api = mockApi({
      ...handlers(["apiKeys:read", "apiKeys:write", "products:read"]),
      "admin.apiKeys.create": () => ({
        ok: true,
        publicId: "k",
        key: "om_live_x",
        keyPrefix: "om",
      }),
    })
    const user = userEvent.setup()
    renderApp("/settings/api-keys?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Create API key" }))
    await user.type(await screen.findByLabelText("Name"), "Temp")
    await user.click(await screen.findByRole("checkbox", { name: "products:read" }))
    await user.type(screen.getByLabelText("Expires"), "2000-01-01")
    await user.click(screen.getByRole("button", { name: "Create key" }))
    expect(await screen.findByText("Pick a future date.")).toBeInTheDocument()
    expect(api.callsTo("admin.apiKeys.create")).toHaveLength(0)

    await user.clear(screen.getByLabelText("Expires"))
    await user.type(screen.getByLabelText("Expires"), "2999-06-30")
    await user.click(screen.getByRole("button", { name: "Create key" }))
    await waitFor(() => expect(api.callsTo("admin.apiKeys.create")).toHaveLength(1))
    expect(api.callsTo("admin.apiKeys.create")[0]?.input).toMatchObject({
      expiresAt: new Date("2999-06-30T23:59:59.999").getTime(),
    })
  })

  it("revokes an active key after confirmation", async () => {
    const api = mockApi({
      ...handlers(["apiKeys:read", "apiKeys:write"]),
      "admin.apiKeys.revoke": () => ({ ok: true }),
    })
    const user = userEvent.setup()
    renderApp("/settings/api-keys?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Revoke" }))
    await user.click(await screen.findByRole("button", { name: "Revoke key" }))

    await waitFor(() => expect(api.callsTo("admin.apiKeys.revoke")).toHaveLength(1))
    expect(api.callsTo("admin.apiKeys.revoke")[0]?.input).toEqual({ publicId: "key_1" })
  })
})
