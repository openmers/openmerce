import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => vi.unstubAllGlobals())

const channels = () => [
  { id: "chn_main", code: "main", defaultCurrency: "USD", defaultLang: "en", isDefault: true },
]

const roles = () => [
  {
    publicId: "rol_1",
    code: "SuperAdmin",
    name: "SuperAdmin",
    description: null,
    isSystem: true,
    permissions: [],
    assignmentCount: 1,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    publicId: "rol_2",
    code: "editor",
    name: "Editor",
    description: null,
    isSystem: false,
    permissions: [],
    assignmentCount: 1,
    createdAt: 0,
    updatedAt: 0,
  },
]

const admin = (overrides: Record<string, unknown> = {}) => ({
  publicId: "adm_2",
  name: "Grace",
  email: "grace@example.com",
  status: "active",
  assignments: [{ roleId: "rol_2", roleCode: "editor", channelId: "chn_main" }],
  createdAt: 0,
  ...overrides,
})

function base(permissions: string[], detail: Record<string, unknown>) {
  return mockApi({
    "admin.me": me(permissions),
    "admin.admins.get": () => detail,
    "admin.roles.list": roles,
    "admin.channels.list": channels,
  })
}

const WRITE = ["admins:read", "admins:write", "roles:read", "channels:read"]

describe("AdminDetail", () => {
  it("disables write controls on your own row and shows a hint", async () => {
    base(WRITE, admin({ publicId: "adm_1", name: "Ada", assignments: [] }))
    renderApp("/settings/admins/adm_1?embedded=1")

    expect(await screen.findByRole("heading", { name: "Ada" })).toBeInTheDocument()
    expect(
      await screen.findByText("You cannot change your own roles or status."),
    ).toBeInTheDocument()
    expect(await screen.findByRole("button", { name: "Add assignment" })).toBeDisabled()
    expect(screen.getByRole("switch", { name: "Active" })).toBeDisabled()
    expect(screen.getByRole("combobox", { name: "Role" })).toBeDisabled()
  })

  it("adds, removes and suspends for another admin", async () => {
    const api = base(WRITE, admin())
    const user = userEvent.setup()
    renderApp("/settings/admins/adm_2?embedded=1")

    await screen.findByRole("heading", { name: "Grace" })
    await user.click(await screen.findByRole("combobox", { name: "Role" }))
    await user.click(await screen.findByRole("option", { name: "SuperAdmin" }))
    await user.click(await screen.findByRole("button", { name: "Add assignment" }))
    await waitFor(() =>
      expect(api.callsTo("admin.admins.assign")[0]?.input).toEqual({
        adminId: "adm_2",
        roleId: "rol_1",
        channelId: null,
      }),
    )

    await user.click(screen.getByRole("button", { name: "Remove editor" }))
    await waitFor(() =>
      expect(api.callsTo("admin.admins.unassign")[0]?.input).toEqual({
        adminId: "adm_2",
        roleId: "rol_2",
        channelId: "chn_main",
      }),
    )

    await user.click(screen.getByRole("switch", { name: "Active" }))
    await waitFor(() =>
      expect(api.callsTo("admin.admins.setStatus")[0]?.input).toEqual({
        adminId: "adm_2",
        status: "suspended",
      }),
    )
  })

  it("shows the API message when an assignment is refused", async () => {
    const api = mockApi({
      "admin.me": me(WRITE),
      "admin.admins.get": () => admin(),
      "admin.roles.list": roles,
      "admin.channels.list": channels,
      "admin.admins.assign": () => {
        throw new ApiFail("FORBIDDEN", 403)
      },
    })
    const user = userEvent.setup()
    renderApp("/settings/admins/adm_2?embedded=1")

    await user.click(await screen.findByRole("combobox", { name: "Role" }))
    await user.click(await screen.findByRole("option", { name: "SuperAdmin" }))
    await user.click(await screen.findByRole("button", { name: "Add assignment" }))

    expect(
      await screen.findByText("You do not have permission for this action."),
    ).toBeInTheDocument()
    expect(api.callsTo("admin.admins.assign")).toHaveLength(1)
  })

  it("hides write controls without admins:write", async () => {
    base(["admins:read", "roles:read", "channels:read"], admin())
    renderApp("/settings/admins/adm_2?embedded=1")

    expect(await screen.findByRole("heading", { name: "Grace" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Add assignment" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Remove editor" })).not.toBeInTheDocument()
    expect(screen.queryByRole("switch", { name: "Active" })).not.toBeInTheDocument()
  })
})
