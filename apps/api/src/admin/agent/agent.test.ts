import { afterEach, describe, expect, it } from "vitest"
import { fakeProvider } from "../../features/agent/__testing__/fakeProvider"
import { addAdmin, closeAll, harness, type Json, settle } from "./__testing__/harness"

afterEach(closeAll)

describe("admin agent endpoints", () => {
  it("reports not configured without an LLM endpoint and refuses to send", async () => {
    const { call } = await harness()
    expect((await call("agent/status")).body).toEqual({ configured: false })
    const { body } = await call("agent/sessions/create", {})
    expect((await call("agent/send", { sessionId: body.id, text: "hi" })).status).toBe(409)
  })

  it("runs a read tool through the real procedure; a second send while running is rejected", async () => {
    let open = () => {}
    const gate = new Promise<void>((resolve) => {
      open = resolve
    })
    const { provider } = fakeProvider(
      [
        { reasoning: "look", calls: [["products_list", '{"limit":5}']] },
        { text: "No products yet." },
      ],
      gate,
    )
    const { call } = await harness({ provider, effort: "high" })
    expect((await call("agent/status")).body).toEqual({ configured: true, model: "fake-model" })

    const { body: created } = await call("agent/sessions/create", { title: "Stock" })
    const id = created.id as string
    expect(id).toMatch(/^ags_/)
    expect((await call("agent/send", { sessionId: id, text: "what sells?" })).status).toBe(200)
    expect((await call("agent/send", { sessionId: id, text: "again" })).status).toBe(409)

    open()
    const view = await settle(call, id)
    expect(view.session.status).toBe("idle")
    expect(view.messages.map((m: Json) => [m.role, m.text, m.reasoning])).toEqual([
      ["user", "what sells?", null],
      ["assistant", null, "look"],
      ["assistant", "No products yet.", null],
    ])
    expect(view.toolCalls).toMatchObject([
      { name: "products_list", status: "done", resultSummary: "0 rows" },
    ])
    expect((await call("agent/sessions/list")).body.items).toHaveLength(1)
    expect((await call("agent/sessions/get", { id: "ags_missing" })).status).toBe(404)
  })

  it("a user without products:write gets a FORBIDDEN tool result and no product row", async () => {
    const { provider } = fakeProvider([
      {
        calls: [
          [
            "products_create",
            JSON.stringify({
              translations: [{ lang: "en", name: "Injected", slug: "injected" }],
              variants: [{ sku: "I-1", taxCategoryCode: "standard" }],
            }),
          ],
        ],
      },
      { text: "You lack permission." },
    ])
    const h = await harness({ provider, effort: "high" })
    await addAdmin(h.sqlite, {
      code: "limited",
      email: "limited@example.com",
      password: "limited-1",
      permissions: ["agent:use"],
    })
    expect(
      (await h.call("auth/login", { email: "limited@example.com", password: "limited-1" })).status,
    ).toBe(200)
    const { body: created } = await h.call("agent/sessions/create", {})
    expect(
      (await h.call("agent/send", { sessionId: created.id, text: "add a product" })).status,
    ).toBe(200)

    const view = await settle(h.call, created.id)
    expect(view.toolCalls).toMatchObject([
      { name: "products_create", status: "failed", resultSummary: "error: FORBIDDEN" },
    ])
    const count = h.sqlite.write.prepare("SELECT COUNT(*) AS n FROM products").get() as {
      n: number
    }
    expect(count.n).toBe(0)
  })
})
