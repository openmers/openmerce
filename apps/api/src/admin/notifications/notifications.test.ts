import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { cookieOf, harness, NOW, pair, setupAndLogin } from "../products/__testing__/harness"

type ListBody = {
  emailConfigured: boolean
  items: {
    type: string
    lang: string
    channel: string
    enabled: boolean
    templateStored: boolean
  }[]
}
type TemplateBody = {
  subject: string
  html: string
  default: { subject: string; html: string }
  customized: boolean
  variables: string[]
}

async function body<T>(res: Response): Promise<T> {
  return (await res.json()).json as T
}

const target = { type: "order_placed", lang: "en" } as const

/** A second, non-default channel with one stored template for channel isolation checks. */
function seedOtherChannel(h: Awaited<ReturnType<typeof harness>>) {
  const info = h.sqlite.write
    .prepare(
      `INSERT INTO channels (public_id, code, default_currency, currencies, default_lang, langs,
         is_default, timezone, settings, settings_version, created_at, updated_at)
       VALUES ('chn_beta', 'beta', 'USD', '["USD"]', 'en', '["en"]', 0, 'UTC', '{}', 0, ?, ?)`,
    )
    .run(NOW, NOW)
  const id = Number(info.lastInsertRowid)
  h.sqlite.write
    .prepare(
      `INSERT INTO notification_templates (type, channel, sales_channel_id, lang, subject, body,
         version, created_at, updated_at)
       VALUES ('order_placed', 'email', ?, 'en', 'BETA {{ number }}', '<p>beta</p>', 0, ?, ?)`,
    )
    .run(id, NOW, NOW)
  return id
}

describe("admin notifications", () => {
  it("lists every type × language with provider status and template flags", async () => {
    const h = await harness()
    seedOtherChannel(h)
    const cookie = await setupAndLogin(h)
    const list = await body<ListBody>(await h.call("notifications/list", {}, cookie))
    expect(list.emailConfigured).toBe(false)
    expect(list.items).toHaveLength(16)
    expect(list.items.filter((row) => row.channel === "email")).toHaveLength(16)
    expect(list.items.find((row) => row.type === "order_placed" && row.lang === "en")).toEqual({
      type: "order_placed",
      lang: "en",
      channel: "email",
      enabled: true,
      templateStored: false,
    })
  })

  it("requires settings:read to read and settings:write to write", async () => {
    const h = await harness()
    await setupAndLogin(h)
    expect((await h.call("notifications/list", {})).status).toBe(401)
    await createAdminUser(h.sqlite.write, {
      publicId: "adm_notif_reader",
      name: "Reader",
      email: "notif-reader@example.com",
      password: "notif-reader-123",
      role: { code: "notif_reader", permissions: ["settings:read"], channelId: 1 },
      now: NOW,
    })
    const login = await h.call("auth/login", {
      email: "notif-reader@example.com",
      password: "notif-reader-123",
    })
    const cookie = pair(cookieOf(login))
    expect((await h.call("notifications/list", {}, cookie)).status).toBe(200)
    expect((await h.call("notifications/preview", target, cookie)).status).toBe(200)
    expect(
      (await h.call("notifications/templates/save", { ...target, html: "<p>x</p>" }, cookie))
        .status,
    ).toBe(403)
    expect((await h.call("notifications/testSend", target, cookie)).status).toBe(403)
    expect(
      (
        await h.call(
          "notifications/settings/update",
          { type: "order_placed", enabled: false },
          cookie,
        )
      ).status,
    ).toBe(403)
  })

  it("returns the effective template, its default and the sample variables", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const view = await body<TemplateBody>(
      await h.call("notifications/templates/get", target, cookie),
    )
    expect(view.customized).toBe(false)
    expect(view.subject).toBe(view.default.subject)
    expect(view.subject).toBe("Your order {{ number }} is confirmed")
    expect(view.variables).toEqual(
      expect.arrayContaining(["number", "customerName", "#each lines", "name"]),
    )
  })

  it("saves, reports as customized/stored, then resets", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const saved = await h.call(
      "notifications/templates/save",
      { ...target, subject: "[{{ number }}] custom", html: "<p>{{ customerName }}</p>" },
      cookie,
    )
    expect(saved.status).toBe(200)
    const view = await body<TemplateBody>(
      await h.call("notifications/templates/get", target, cookie),
    )
    expect(view).toMatchObject({
      subject: "[{{ number }}] custom",
      html: "<p>{{ customerName }}</p>",
      customized: true,
    })
    const list = await body<ListBody>(await h.call("notifications/list", {}, cookie))
    expect(
      list.items.find((row) => row.type === "order_placed" && row.lang === "en")?.templateStored,
    ).toBe(true)

    expect((await h.call("notifications/templates/reset", target, cookie)).status).toBe(200)
    const reset = await body<TemplateBody>(
      await h.call("notifications/templates/get", target, cookie),
    )
    expect(reset.customized).toBe(false)
    expect(reset.subject).toBe(reset.default.subject)
  })

  it("refuses a template that does not render, a CR/LF subject and over-long input", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const cases = [
      { subject: "{{ number", html: "<p>x</p>" },
      { subject: "Hi\r\nWorld", html: "<p>x</p>" },
      { subject: "x".repeat(201), html: "<p>x</p>" },
      { subject: "ok", html: "x".repeat(20_001) },
    ]
    for (const input of cases) {
      const res = await h.call("notifications/templates/save", { ...target, ...input }, cookie)
      expect(res.status).toBe(400)
      expect((await body<{ code: string }>(res)).code).toBe("BAD_REQUEST")
    }
  })

  it("previews unsaved content without storing it", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const res = await h.call(
      "notifications/preview",
      { ...target, subject: "Hi {{ customerName }}", html: "<p>{{ total }}</p>" },
      cookie,
    )
    expect(res.status).toBe(200)
    const preview = await body<{ subject: string; html: string }>(res)
    expect(preview.subject).toBe("Hi Ada Lovelace")
    expect(preview.html).toContain("<p>$45.00</p>")
    const list = await body<ListBody>(await h.call("notifications/list", {}, cookie))
    expect(list.items.some((row) => row.templateStored)).toBe(false)
  })

  it("keeps another channel's template out of this channel", async () => {
    const h = await harness()
    seedOtherChannel(h)
    const cookie = await setupAndLogin(h)
    const view = await body<TemplateBody>(
      await h.call("notifications/templates/get", target, cookie),
    )
    expect(view.customized).toBe(false)
    expect(view.subject).toBe("Your order {{ number }} is confirmed")
  })
})
