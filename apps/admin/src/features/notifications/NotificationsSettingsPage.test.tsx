import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { me, mockApi } from "../../test/http"
import { renderApp } from "../../test/renderApp"
import { NOTIFICATION_TYPE_ORDER } from "./notificationTypes"

afterEach(() => vi.unstubAllGlobals())

const langs = ["en", "tr"] as const

const list = (emailConfigured: boolean) => ({
  emailConfigured,
  items: NOTIFICATION_TYPE_ORDER.flatMap((type) =>
    langs.map((lang) => ({
      type,
      lang,
      channel: "email" as const,
      enabled: true,
      templateStored: lang === "tr",
    })),
  ),
})

const template = (input: { type: string; lang: string }) => ({
  subject: `${input.type} ${input.lang} subject`,
  html: `<p>${input.type} ${input.lang}</p>`,
  default: { subject: "Default", html: "<p>Default</p>" },
  customized: input.lang === "tr",
  variables: ["customerName", "orderNumber"],
})

const base = {
  "admin.me": me(["settings:read", "settings:write"]),
  "admin.notifications.list": () => list(true),
  "admin.notifications.templates.get": (input: unknown) =>
    template(input as { type: string; lang: string }),
  "admin.notifications.preview": (input: unknown) => ({
    subject: `Preview ${(input as { type: string }).type}`,
    html: "<p>Preview body</p>",
  }),
  "admin.notifications.settings.update": (input: unknown) => ({
    enabled: (input as { enabled: boolean }).enabled,
  }),
  "admin.notifications.templates.save": () => ({ ok: true }),
  "admin.notifications.templates.reset": () => ({ ok: true }),
  "admin.notifications.testSend": () => ({ status: "sent" as const }),
}

describe("Notifications settings", () => {
  it("toggles a notification type through the API", async () => {
    const api = mockApi(base)
    const user = userEvent.setup()
    renderApp("/settings/notifications?embedded=1")

    const toggle = await screen.findByRole("switch", { name: "Enable Order placed" })
    await user.click(toggle)

    await waitFor(() =>
      expect(api.callsTo("admin.notifications.settings.update")[0]?.input).toEqual({
        type: "order_placed",
        enabled: false,
      }),
    )
    expect(screen.getByRole("switch", { name: "Enable Password reset" })).toBeDisabled()
  })

  it("saves the edited template for the active language", async () => {
    const api = mockApi(base)
    const user = userEvent.setup()
    renderApp("/settings/notifications?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Edit Order placed" }))
    const subject = await screen.findByLabelText("Subject (EN)")
    await user.clear(subject)
    await user.type(subject, "Welcome aboard")
    await user.click(screen.getByRole("button", { name: "Save" }))

    await waitFor(() =>
      expect(api.callsTo("admin.notifications.templates.save")[0]?.input).toEqual({
        type: "order_placed",
        lang: "en",
        subject: "Welcome aboard",
        html: "<p>order_placed en</p>",
      }),
    )
  })

  it("keeps unsaved edits when switching language", async () => {
    const user = userEvent.setup()
    mockApi(base)
    renderApp("/settings/notifications?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Edit Order placed" }))
    const subject = await screen.findByLabelText("Subject (EN)")
    await user.clear(subject)
    await user.type(subject, "Draft subject")
    await user.click(screen.getByRole("tab", { name: "TR" }))
    await user.click(screen.getByRole("tab", { name: "EN" }))

    expect(screen.getByLabelText("Subject (EN)")).toHaveValue("Draft subject")
  })

  it("renders the preview in a sandboxed iframe", async () => {
    const user = userEvent.setup()
    mockApi(base)
    renderApp("/settings/notifications?embedded=1")

    await user.click(await screen.findByRole("button", { name: "Edit Order placed" }))
    await user.click(await screen.findByRole("button", { name: "Preview" }))

    const frame = await screen.findByTitle("Template preview")
    expect(frame).toHaveAttribute("sandbox", "")
    expect(frame).toHaveAttribute("srcdoc", "<p>Preview body</p>")
  })

  it("warns when no e-mail provider is configured", async () => {
    mockApi({ ...base, "admin.notifications.list": () => list(false) })
    renderApp("/settings/notifications?embedded=1")

    expect(await screen.findByText(/No e-mail provider is configured/)).toBeInTheDocument()
  })

  it("does not offer editing without settings:write", async () => {
    mockApi({
      ...base,
      "admin.me": me(["settings:read"]),
      "admin.notifications.list": () => list(true),
    })
    renderApp("/settings/notifications?embedded=1")

    expect(await screen.findByRole("switch", { name: "Enable Order placed" })).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument()
  })
})
