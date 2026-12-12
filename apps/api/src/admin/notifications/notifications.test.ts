import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { cookieOf, HOST, harness, NOW, pair, setupAndLogin } from "../products/__testing__/harness"

type H = Awaited<ReturnType<typeof harness>>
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

/** hc client of the migrated notification routes; `body` reads its plain JSON output. */
const client = (h: H, cookie?: string) => rpcTestClient(h.app, HOST, cookie).admin.notifications
async function body<T>(res: Response): Promise<T> {
  return (await res.json()) as T
}

const target = { type: "order_placed", lang: "en" } as const
type TypeCode = Parameters<
  ReturnType<typeof client>["templates"]["get"]["$post"]
>[0]["json"]["type"]

/** A second, non-default channel with one stored template for channel isolation checks. */
function seedOtherChannel(h: H) {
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
    const list = await body<ListBody>(await client(h, cookie).list.$post({ json: {} }))
    expect(list.emailConfigured).toBe(false)
    expect(list.items).toHaveLength(34)
    expect(list.items.filter((row) => row.channel === "email")).toHaveLength(34)
    expect(list.items.find((row) => row.type === "order_cancelled" && row.lang === "en")).toEqual({
      type: "order_cancelled",
      lang: "en",
      channel: "email",
      enabled: true,
      templateStored: false,
    })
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
    expect((await client(h).list.$post({ json: {} })).status).toBe(401)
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
    const notifications = client(h, cookie)
    expect((await notifications.list.$post({ json: {} })).status).toBe(200)
    expect((await notifications.preview.$post({ json: target })).status).toBe(200)
    expect(
      (
        await notifications.templates.save.$post({
          json: { ...target, subject: "x", html: "<p>x</p>" },
        })
      ).status,
    ).toBe(403)
    expect((await notifications.testSend.$post({ json: target })).status).toBe(403)
    expect(
      (
        await notifications.settings.update.$post({
          json: { type: "order_placed", enabled: false },
        })
      ).status,
    ).toBe(403)
  })

  it("returns the effective template, its default and the sample variables", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const view = await body<TemplateBody>(
      await client(h, cookie).templates.get.$post({ json: target }),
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
    const notifications = client(h, cookie)
    const saved = await notifications.templates.save.$post({
      json: { ...target, subject: "[{{ number }}] custom", html: "<p>{{ customerName }}</p>" },
    })
    expect(saved.status).toBe(200)
    const view = await body<TemplateBody>(await notifications.templates.get.$post({ json: target }))
    expect(view).toMatchObject({
      subject: "[{{ number }}] custom",
      html: "<p>{{ customerName }}</p>",
      customized: true,
    })
    const list = await body<ListBody>(await notifications.list.$post({ json: {} }))
    expect(
      list.items.find((row) => row.type === "order_placed" && row.lang === "en")?.templateStored,
    ).toBe(true)

    expect((await notifications.templates.reset.$post({ json: target })).status).toBe(200)
    const reset = await body<TemplateBody>(
      await notifications.templates.get.$post({ json: target }),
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
      const res = await client(h, cookie).templates.save.$post({ json: { ...target, ...input } })
      expect(res.status).toBe(400)
      expect((await body<{ code: string }>(res)).code).toBe("BAD_REQUEST")
    }
  })

  it("previews unsaved content without storing it", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const notifications = client(h, cookie)
    const res = await notifications.preview.$post({
      json: { ...target, subject: "Hi {{ customerName }}", html: "<p>{{ total }}</p>" },
    })
    expect(res.status).toBe(200)
    const preview = await body<{ subject: string; html: string }>(res)
    expect(preview.subject).toBe("Hi Ada Lovelace")
    expect(preview.html).toContain("<p>$45.00</p>")
    const list = await body<ListBody>(await notifications.list.$post({ json: {} }))
    expect(list.items.some((row) => row.templateStored)).toBe(false)
  })

  it("edits, previews and resets every registered type's template", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const notifications = client(h, cookie)
    const list = await body<ListBody>(await notifications.list.$post({ json: {} }))
    const types = [...new Set(list.items.map((row) => row.type))] as TypeCode[]
    for (const type of types) {
      const json = { type, lang: "tr" } as const
      const view = await body<TemplateBody>(await notifications.templates.get.$post({ json }))
      const preview = await notifications.preview.$post({ json: { ...json, ...view.default } })
      expect(preview.status, type).toBe(200)
      const saved = await notifications.templates.save.$post({
        json: { ...json, subject: `${type} custom`, html: view.default.html },
      })
      expect(saved.status, type).toBe(200)
      expect((await notifications.templates.reset.$post({ json })).status, type).toBe(200)
    }
  })

  it("keeps another channel's template out of this channel", async () => {
    const h = await harness()
    seedOtherChannel(h)
    const cookie = await setupAndLogin(h)
    const view = await body<TemplateBody>(
      await client(h, cookie).templates.get.$post({ json: target }),
    )
    expect(view.customized).toBe(false)
    expect(view.subject).toBe("Your order {{ number }} is confirmed")
  })
})
