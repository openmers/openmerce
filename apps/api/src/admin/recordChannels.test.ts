import { insertChannel } from "@openmers/core"
import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { fakeProvider } from "../features/agent/__testing__/fakeProvider"
import {
  addAdmin,
  harness as agentHarness,
  closeAll,
  type Json,
  settle,
} from "./agent/__testing__/harness"
import {
  cookieOf,
  type H,
  HOST,
  harness,
  NOW,
  pair,
  setupAndLogin,
} from "./products/__testing__/harness"

afterEach(closeAll)

const WHOLESALE = {
  publicId: "chn_wholesale",
  code: "wholesale",
  type: "b2b" as const,
  defaultCurrency: "EUR",
  currencies: ["EUR"],
  defaultLang: "en",
  langs: ["en"],
}

const channelId = (h: { sqlite: H["sqlite"] }, publicId: string) =>
  (
    h.sqlite.write.prepare("SELECT id FROM channels WHERE public_id = ?").get(publicId) as {
      id: number
    }
  ).id

/**
 * A main channel with a signed-in owner (all channels) and an admin whose only role is bound to the
 * wholesale channel. `asB` calls with that admin's session and the wholesale channel header.
 */
async function twoChannels() {
  const h = await harness()
  h.setup()
  await insertChannel(h.platform, WHOLESALE, NOW)
  const owner = await setupAndLogin(h)
  await createAdminUser(h.sqlite.write, {
    publicId: "adm_wholesale",
    name: "Wholesale",
    email: "wholesale@example.com",
    password: "wholesale-123",
    role: {
      code: "wholesale_all",
      permissions: [
        "settings:read",
        "settings:write",
        "promotions:read",
        "promotions:write",
        "products:read",
        "products:write",
        "products:delete",
      ],
      channelId: channelId(h, "chn_wholesale"),
    },
    now: NOW,
  })
  const login = await h.call("auth/login", {
    email: "wholesale@example.com",
    password: "wholesale-123",
  })
  const b = pair(cookieOf(login))
  const asB = async (path: string, input: unknown) => {
    const res = await h.app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: b, "x-openmers-channel": "wholesale" },
      body: JSON.stringify({ json: input }),
    })
    return { status: res.status, body: ((await res.json()) as { json: Json }).json }
  }
  const asOwner = async (path: string, input: unknown) => {
    const res = await h.call(path, input, owner)
    return { status: res.status, body: ((await res.json()) as { json: Json }).json }
  }
  return { h, b, asB, asOwner }
}

describe("record-channel checks for a channel-bound admin", () => {
  it("payment methods: a main-only method is invisible and unwritable from the wholesale channel", async () => {
    const { h, b, asB, asOwner } = await twoChannels()
    const method = { name: "Cash", handlerCode: "cashOnDelivery", handlerArgs: { fee: 0 } }
    expect((await asOwner("paymentMethods/create", { ...method, code: "cod" })).status).toBe(200)

    expect((await h.call("paymentMethods/get", { code: "cod" }, b)).status).toBe(403)
    expect((await asB("paymentMethods/get", { code: "cod" })).status).toBe(404)
    const patch = { code: "cod", patch: { name: "Taken" } }
    expect((await asB("paymentMethods/update", patch)).status).toBe(404)
    const move = { code: "cod", channelIds: ["chn_wholesale"] }
    expect((await asB("paymentMethods/setChannels", move)).status).toBe(404)
    expect((await asB("paymentMethods/delete", { code: "cod" })).status).toBe(404)
    expect((await asOwner("paymentMethods/get", { code: "cod" })).body).toMatchObject({
      name: "Cash",
      channelIds: ["chn_main"],
    })

    // Its own channel works; adding a channel it holds no permission in does not.
    expect((await asB("paymentMethods/create", { ...method, code: "bank" })).status).toBe(200)
    expect((await asB("paymentMethods/get", { code: "bank" })).status).toBe(200)
    expect((await asB("paymentMethods/update", { code: "bank", patch: {} })).status).toBe(200)
    const both = { code: "bank", channelIds: ["chn_wholesale", "chn_main"] }
    expect((await asB("paymentMethods/setChannels", both)).status).toBe(403)

    // Linked to both: readable, but a write needs the permission in every channel.
    expect((await asOwner("paymentMethods/setChannels", both)).status).toBe(200)
    expect((await asB("paymentMethods/get", { code: "bank" })).status).toBe(200)
    expect((await asB("paymentMethods/update", { code: "bank", patch: {} })).status).toBe(403)

    // Unlinked: the request-channel permission is enough.
    expect(
      (await asOwner("paymentMethods/setChannels", { code: "cod", channelIds: [] })).status,
    ).toBe(200)
    expect((await asB("paymentMethods/update", patch)).status).toBe(200)
  })

  it("promotions: a main-only promotion is invisible and unwritable from the wholesale channel", async () => {
    const { asB, asOwner } = await twoChannels()
    const created = await asOwner("promotions/create", { name: "Summer" })
    expect(created.status).toBe(200)
    const publicId = created.body.publicId as string

    expect((await asB("promotions/get", { publicId })).status).toBe(404)
    const update = { publicId, version: 0, patch: { name: "Taken" } }
    expect((await asB("promotions/update", update)).status).toBe(404)
    const move = { publicId, channelIds: ["chn_wholesale"] }
    expect((await asB("promotions/setChannels", move)).status).toBe(404)
    expect((await asB("promotions/delete", { publicId })).status).toBe(404)
    expect((await asOwner("promotions/get", { publicId })).body).toMatchObject({
      name: "Summer",
      channelIds: ["chn_main"],
    })
  })

  it("shipping methods: a main-only method is invisible and unwritable from the wholesale channel", async () => {
    const { asB, asOwner } = await twoChannels()
    const created = await asOwner("shippingMethods/create", {
      name: "Flat",
      calculatorCode: "flat",
      calculatorArgs: { amount: 500 },
      taxCategoryCode: "standard",
    })
    expect(created.status).toBe(200)
    const publicId = created.body.publicId as string

    expect((await asB("shippingMethods/get", { publicId })).status).toBe(404)
    const update = { publicId, patch: { name: "Taken" } }
    expect((await asB("shippingMethods/update", update)).status).toBe(404)
    const move = { publicId, channelIds: ["chn_wholesale"] }
    expect((await asB("shippingMethods/setChannels", move)).status).toBe(404)
    expect((await asB("shippingMethods/delete", { publicId })).status).toBe(404)
    expect((await asOwner("shippingMethods/get", { publicId })).body).toMatchObject({
      name: "Flat",
      channelIds: ["chn_main"],
    })
  })

  it("products: single, variant and bulk writes on a main-only product are refused", async () => {
    const { asB, asOwner } = await twoChannels()
    const product = {
      translations: [{ lang: "en", name: "Pen", slug: "pen" }],
      variants: [{ sku: "P-1", taxCategoryCode: "standard" }],
    }
    const created = await asOwner("products/create", product)
    expect(created.status).toBe(200)
    const publicId = created.body.publicId as string
    const variant = (await asOwner("products/get", { publicId })).body.variants[0].publicId

    expect((await asB("products/get", { publicId })).status).toBe(404)
    const update = { publicId, version: 0, patch: { robots: "noindex" } }
    expect((await asB("products/update", update)).status).toBe(404)
    expect((await asB("products/delete", { publicId, version: 0 })).status).toBe(404)
    const added = {
      productPublicId: publicId,
      variant: { sku: "P-2", taxCategoryCode: "standard" },
    }
    expect((await asB("products/variants/create", added)).status).toBe(404)
    const ref = { publicId: variant, productPublicId: publicId, version: 0 }
    expect((await asB("products/variants/update", { ...ref, patch: { sku: "X" } })).status).toBe(
      404,
    )
    expect((await asB("products/variants/remove", ref)).status).toBe(404)

    const deleted = await asB("products/deleteMany", { items: [{ publicId, version: 0 }] })
    expect(deleted.body).toEqual([{ ok: false, index: 0, code: "NOT_FOUND" }])
    const renamed = { ...product, translations: [{ lang: "en", name: "Taken", slug: "pen" }] }
    const upserted = await asB("products/upsertMany", { items: [renamed] })
    expect(upserted.body).toMatchObject([{ ok: false, index: 0, code: "NOT_FOUND" }])

    expect((await asOwner("products/get", { publicId })).body).toMatchObject({
      version: 0,
      translations: [{ name: "Pen" }],
      variants: [{ sku: "P-1" }],
    })
  })

  it("agent tools run the same check: a tool call on another channel's method fails", async () => {
    const { provider } = fakeProvider([
      { calls: [["payment_methods_update", '{"code":"cod","patch":{"name":"Taken"}}']] },
      { text: "Not allowed." },
    ])
    const h = await agentHarness({ provider, effort: "high" })
    await insertChannel(h.platform, WHOLESALE, NOW)
    const method = { code: "cod", name: "Cash", handlerCode: "cashOnDelivery", handlerArgs: {} }
    expect((await h.call("paymentMethods/create", method)).status).toBe(200)
    const move = { code: "cod", channelIds: ["chn_wholesale"] }
    expect((await h.call("paymentMethods/setChannels", move)).status).toBe(200)

    // Bound to the main channel only, while the method is offered only in wholesale.
    await addAdmin(h.sqlite, {
      code: "main_settings",
      email: "main@example.com",
      password: "main-settings-1",
      permissions: ["agent:use", "settings:read", "settings:write"],
    })
    const login = { email: "main@example.com", password: "main-settings-1" }
    expect((await h.call("auth/login", login)).status).toBe(200)
    const { body: session } = await h.call("agent/sessions/create", {})
    expect((await h.call("agent/send", { sessionId: session.id, text: "rename" })).status).toBe(200)
    const view = await settle(h.call, session.id)
    expect(view.toolCalls).toMatchObject([
      { name: "payment_methods_update", status: "failed", resultSummary: "error: NOT_FOUND" },
    ])
    const row = h.sqlite.write.prepare("SELECT name FROM payment_methods WHERE code = 'cod'").get()
    expect(row).toEqual({ name: "Cash" })
  })
})
