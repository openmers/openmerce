import { toast } from "@openmers/ui"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ApiFail, me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"

afterEach(() => {
  vi.unstubAllGlobals()
  toast.dismiss()
})

const PERMISSIONS = ["products:read", "products:write", "roles:read", "roles:write"]

const role = (isSystem = false) => ({
  publicId: "rol_1",
  code: isSystem ? "SuperAdmin" : "editor",
  name: isSystem ? "SuperAdmin" : "Editor",
  description: isSystem ? null : "Store editor",
  isSystem,
  permissions: isSystem ? [] : ["products:read"],
  assignmentCount: 0,
  createdAt: 0,
  updatedAt: 0,
})

const WRITE = ["roles:read", "roles:write"]

function openCreate(handlers: Record<string, (input: unknown) => unknown>) {
  const api = mockApi({
    "admin.me": me(WRITE),
    "admin.roles.permissions": () => PERMISSIONS,
    ...handlers,
  })
  renderApp("/settings/roles/new?embedded=1")
  return { api, user: userEvent.setup() }
}

function openEdit(permissions: string[], handlers: Record<string, (input: unknown) => unknown>) {
  const api = mockApi({
    "admin.me": me(permissions),
    "admin.roles.permissions": () => PERMISSIONS,
    "admin.roles.get": () => role(),
    ...handlers,
  })
  renderApp("/settings/roles/rol_1?embedded=1")
  return { api, user: userEvent.setup() }
}

describe("RoleCreate", () => {
  it("shows an inline error and blocks saving when the permission list fails", async () => {
    openCreate({
      "admin.roles.permissions": () => {
        throw new ApiFail("INTERNAL", 500)
      },
    })

    expect(await screen.findByText(/Permissions unavailable/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled()
  })

  it("creates a role with the checked permissions and an optional description", async () => {
    const { api, user } = openCreate({
      "admin.roles.create": () => ({ ok: true, publicId: "rol_new" }),
      "admin.roles.get": () => role(),
    })

    await user.type(await screen.findByLabelText("Code"), "editor")
    await user.type(await screen.findByLabelText("Name"), "Editor")
    await user.type(await screen.findByLabelText("Description"), "Store editor")
    await user.click(await screen.findByRole("checkbox", { name: "products:read" }))
    await user.click(screen.getByRole("checkbox", { name: "products:write" }))
    await user.click(screen.getByRole("button", { name: "Create" }))

    await waitFor(() => expect(api.callsTo("admin.roles.create")).toHaveLength(1))
    expect(api.callsTo("admin.roles.create")[0]?.input).toEqual({
      code: "editor",
      name: "Editor",
      description: "Store editor",
      permissions: ["products:read", "products:write"],
    })
  })

  it("does not send an empty description as a value", async () => {
    const { api, user } = openCreate({
      "admin.roles.create": () => ({ ok: true, publicId: "rol_new" }),
      "admin.roles.get": () => role(),
    })

    await user.type(await screen.findByLabelText("Code"), "editor")
    await user.type(await screen.findByLabelText("Name"), "Editor")
    await user.click(screen.getByRole("button", { name: "Create" }))

    await waitFor(() => expect(api.callsTo("admin.roles.create")).toHaveLength(1))
    expect(api.callsTo("admin.roles.create")[0]?.input).toMatchObject({
      code: "editor",
      name: "Editor",
      description: null,
    })
  })
})

describe("RoleEdit", () => {
  it("saves name and description and replaces the permission set only when it changed", async () => {
    const { api, user } = openEdit(WRITE, {
      "admin.roles.update": () => ({ ok: true, publicId: "rol_1" }),
      "admin.roles.setPermissions": () => ({
        ok: true,
        publicId: "rol_1",
        permissions: ["products:read", "roles:read"],
      }),
    })

    expect(await screen.findByLabelText("Code")).toBeDisabled()
    const name = await screen.findByLabelText("Name")
    await user.clear(name)
    await user.type(name, "Editor team")
    await user.click(screen.getByRole("checkbox", { name: "roles:read" }))
    await user.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() => expect(api.callsTo("admin.roles.update")).toHaveLength(1))
    expect(api.callsTo("admin.roles.update")[0]?.input).toEqual({
      publicId: "rol_1",
      patch: { name: "Editor team", description: "Store editor" },
    })
    await waitFor(() =>
      expect(api.callsTo("admin.roles.setPermissions")[0]?.input).toEqual({
        publicId: "rol_1",
        permissions: ["products:read", "roles:read"],
      }),
    )
  })

  it("does not call setPermissions when the permission set is unchanged", async () => {
    const { api, user } = openEdit(WRITE, {
      "admin.roles.update": () => ({ ok: true, publicId: "rol_1" }),
    })

    await user.click(await screen.findByRole("button", { name: "Save" }))
    await waitFor(() => expect(api.callsTo("admin.roles.update")).toHaveLength(1))
    expect(api.callsTo("admin.roles.setPermissions")).toHaveLength(0)
  })

  it("hides write controls without roles:write", async () => {
    openEdit(["roles:read"], {})

    expect(await screen.findByLabelText("Name")).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument()
  })

  it("treats a system role as read-only", async () => {
    const api = mockApi({
      "admin.me": me(WRITE),
      "admin.roles.permissions": () => PERMISSIONS,
      "admin.roles.get": () => role(true),
    })
    renderApp("/settings/roles/rol_1?embedded=1")

    expect(await screen.findByText("SuperAdmin holds every permission.")).toBeInTheDocument()
    expect(screen.queryByRole("checkbox", { name: "products:read" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument()
    expect(api.callsTo("admin.roles.setPermissions")).toHaveLength(0)
  })
})
