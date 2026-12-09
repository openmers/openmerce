import type { EmailMessage, EmailProvider } from "@openmers/core"
import { describe, expect, it } from "vitest"
import { rpcTestClient } from "../../rpc/__testing__/hc"
import { HOST, harness, OWNER, setupAndLogin } from "../products/__testing__/harness"

type H = Awaited<ReturnType<typeof harness>>
type ListBody = { emailConfigured: boolean; items: { type: string; enabled: boolean }[] }
type SendBody = { status: string; error?: string }

const client = (h: H, cookie?: string) => rpcTestClient(h.app, HOST, cookie).admin.notifications
async function body<T>(res: Response): Promise<T> {
  return (await res.json()) as T
}

const target = { type: "order_placed", lang: "en" } as const

describe("admin notification send and settings", () => {
  it("sends a test only to the signed-in admin and reports a missing provider", async () => {
    const sent: EmailMessage[] = []
    const email: EmailProvider = {
      send: async (message) => {
        sent.push(message)
        return { providerId: "test" }
      },
    }
    const h = await harness({ notify: { email, from: "no-reply@shop.test" } })
    const cookie = await setupAndLogin(h)
    const list = await body<ListBody>(await client(h, cookie).list.$post({ json: {} }))
    expect(list.emailConfigured).toBe(true)
    const res = await client(h, cookie).testSend.$post({
      json: { ...target },
    })
    expect(await body<SendBody>(res)).toEqual({ status: "sent" })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ to: OWNER.email, from: "no-reply@shop.test" })
    expect(sent[0]?.subject).toContain("ORD-1001")

    const bare = await harness()
    const bareCookie = await setupAndLogin(bare)
    expect(
      await body<SendBody>(await client(bare, bareCookie).testSend.$post({ json: target })),
    ).toEqual({ status: "skipped_no_provider" })
  })

  it("redacts provider errors instead of leaking the address or SMTP URL", async () => {
    const email: EmailProvider = {
      send: async () => {
        throw new Error(`connect smtp://user:secret@mail.test failed for ${OWNER.email}`)
      },
    }
    const h = await harness({ notify: { email } })
    const cookie = await setupAndLogin(h)
    const result = await body<SendBody>(await client(h, cookie).testSend.$post({ json: target }))
    expect(result.status).toBe("failed")
    expect(result.error).toBeDefined()
    expect(result.error).not.toContain("smtp://")
    expect(result.error).not.toContain("secret")
    expect(result.error).not.toContain(OWNER.email)
  })

  it("enables/disables a type and never disables password_reset", async () => {
    const h = await harness()
    const cookie = await setupAndLogin(h)
    const notifications = client(h, cookie)
    expect(
      (
        await notifications.settings.update.$post({
          json: { type: "order_placed", enabled: false },
        })
      ).status,
    ).toBe(200)
    let list = await body<ListBody>(await notifications.list.$post({ json: {} }))
    expect(
      list.items.filter((row) => row.type === "order_placed").every((row) => !row.enabled),
    ).toBe(true)

    const refused = await notifications.settings.update.$post({
      json: { type: "password_reset", enabled: false },
    })
    expect(refused.status).toBe(400)
    expect((await body<{ code: string }>(refused)).code).toBe("BAD_REQUEST")

    await notifications.settings.update.$post({ json: { type: "order_placed", enabled: true } })
    list = await body<ListBody>(await notifications.list.$post({ json: {} }))
    expect(
      list.items.filter((row) => row.type === "order_placed").every((row) => row.enabled),
    ).toBe(true)
  })
})
