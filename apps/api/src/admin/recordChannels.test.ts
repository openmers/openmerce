import { insertChannel } from "@openmers/core"
import { hc } from "hono/client"
import { afterEach, describe, expect, it } from "vitest"
import { fakeProvider } from "../features/agent/__testing__/fakeProvider"
import type { RpcApp } from "../rpc"
import { rpcTestClient } from "../rpc/__testing__/hc"
import { twoChannels, WHOLESALE } from "./__testing__/twoChannels"
import {
  OWNER as AGENT_OWNER,
  addAdmin,
  harness as agentHarness,
  closeAll,
  HOST,
  settle,
} from "./agent/__testing__/harness"
import {
  cookieOf,
  type H,
  NOW,
  OWNER,
  pair,
  HOST as SHOP_HOST,
} from "./products/__testing__/harness"

afterEach(closeAll)

/** Admin client for the wholesale channel (its cookie plus the channel header). */
function wholesaleAdmin(h: Pick<H, "app">, b: string) {
  return hc<RpcApp>(`http://${SHOP_HOST}/rpc`, {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => h.app.request(input, init),
    headers: { cookie: b, "x-openmers-channel": "wholesale" },
  }).admin
}

async function ownerClients(h: Awaited<ReturnType<typeof twoChannels>>["h"]) {
  const login = await h.call("auth/login", { email: OWNER.email, password: OWNER.password })
  return rpcTestClient(h.app, SHOP_HOST, pair(cookieOf(login))).admin
}

describe("record-channel checks for a channel-bound admin", () => {
  it("payment methods: a main-only method is invisible and unwritable from the wholesale channel", async () => {
    const { h, b } = await twoChannels()
    const owner = await ownerClients(h)
    const wholesale = wholesaleAdmin(h, b).paymentMethods
    const wholesaleNoChannel = rpcTestClient(h.app, SHOP_HOST, b).admin.paymentMethods
    const method = { name: "Cash", handlerCode: "cashOnDelivery", handlerArgs: { fee: 0 } }
    expect(
      (await owner.paymentMethods.create.$post({ json: { ...method, code: "cod" } })).status,
    ).toBe(200)

    expect((await wholesaleNoChannel.get.$post({ json: { code: "cod" } })).status).toBe(403)
    expect((await wholesale.get.$post({ json: { code: "cod" } })).status).toBe(404)
    const patch = { code: "cod", patch: { name: "Taken" } }
    expect((await wholesale.update.$post({ json: patch })).status).toBe(404)
    const move = { code: "cod", channelIds: ["chn_wholesale"] }
    expect((await wholesale.setChannels.$post({ json: move })).status).toBe(404)
    expect((await wholesale.delete.$post({ json: { code: "cod" } })).status).toBe(404)
    expect(
      await (await owner.paymentMethods.get.$post({ json: { code: "cod" } })).json(),
    ).toMatchObject({ name: "Cash", channelIds: ["chn_main"] })

    // Its own channel works; adding a channel it holds no permission in does not.
    expect((await wholesale.create.$post({ json: { ...method, code: "bank" } })).status).toBe(200)
    expect((await wholesale.get.$post({ json: { code: "bank" } })).status).toBe(200)
    expect((await wholesale.update.$post({ json: { code: "bank", patch: {} } })).status).toBe(200)
    const both = { code: "bank", channelIds: ["chn_wholesale", "chn_main"] }
    expect((await wholesale.setChannels.$post({ json: both })).status).toBe(403)

    // Linked to both: readable, but a write needs the permission in every channel.
    expect((await owner.paymentMethods.setChannels.$post({ json: both })).status).toBe(200)
    expect((await wholesale.get.$post({ json: { code: "bank" } })).status).toBe(200)
    expect((await wholesale.update.$post({ json: { code: "bank", patch: {} } })).status).toBe(403)

    // Unlinked: the request-channel permission is enough.
    expect(
      (await owner.paymentMethods.setChannels.$post({ json: { code: "cod", channelIds: [] } }))
        .status,
    ).toBe(200)
    expect((await wholesale.update.$post({ json: patch })).status).toBe(200)
  })

  it("promotions: a main-only promotion is invisible and unwritable from the wholesale channel", async () => {
    const { h, b } = await twoChannels()
    const owner = await ownerClients(h)
    const wholesale = wholesaleAdmin(h, b).promotions
    const created = await owner.promotions.create.$post({ json: { name: "Summer" } })
    expect(created.status).toBe(200)
    const publicId = ((await created.json()) as { publicId: string }).publicId

    expect((await wholesale.get.$post({ json: { publicId } })).status).toBe(404)
    const update = { publicId, version: 0, patch: { name: "Taken" } }
    expect((await wholesale.update.$post({ json: update })).status).toBe(404)
    const move = { publicId, channelIds: ["chn_wholesale"] }
    expect((await wholesale.setChannels.$post({ json: move })).status).toBe(404)
    expect((await wholesale.delete.$post({ json: { publicId } })).status).toBe(404)
    expect(await (await owner.promotions.get.$post({ json: { publicId } })).json()).toMatchObject({
      name: "Summer",
      channelIds: ["chn_main"],
    })
  })

  it("shipping methods: a main-only method is invisible and unwritable from the wholesale channel", async () => {
    const { h, b } = await twoChannels()
    const owner = await ownerClients(h)
    const wholesale = wholesaleAdmin(h, b).shippingMethods
    const created = await owner.shippingMethods.create.$post({
      json: {
        name: "Flat",
        calculatorCode: "flat",
        calculatorArgs: { amount: 500 },
        taxCategoryCode: "standard",
      },
    })
    expect(created.status).toBe(200)
    const publicId = ((await created.json()) as { publicId: string }).publicId

    expect((await wholesale.get.$post({ json: { publicId } })).status).toBe(404)
    const update = { publicId, patch: { name: "Taken" } }
    expect((await wholesale.update.$post({ json: update })).status).toBe(404)
    const move = { publicId, channelIds: ["chn_wholesale"] }
    expect((await wholesale.setChannels.$post({ json: move })).status).toBe(404)
    expect((await wholesale.delete.$post({ json: { publicId } })).status).toBe(404)
    expect(
      await (await owner.shippingMethods.get.$post({ json: { publicId } })).json(),
    ).toMatchObject({ name: "Flat", channelIds: ["chn_main"] })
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
    expect((await asB("products/duplicate", { publicId })).status).toBe(404)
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
    const copy = await asOwner("products/duplicate", { publicId })
    expect(copy.status).toBe(200)
    expect((await asOwner("products/get", { publicId: copy.body.publicId })).body).toMatchObject({
      status: "draft",
      translations: [{ name: "Pen (copy)", slug: "pen-copy" }],
      variants: [{ sku: "P-1-copy" }],
    })
  })

  it("agent tools run the same check: a tool call on another channel's method fails", async () => {
    const { provider } = fakeProvider([
      { calls: [["payment_methods_update", '{"code":"cod","patch":{"name":"Taken"}}']] },
      { text: "Not allowed." },
    ])
    const h = await agentHarness({ provider, effort: "high" })
    await insertChannel(h.platform, WHOLESALE, NOW)
    const login = await h.app.request(`http://${HOST}/rpc/admin/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: AGENT_OWNER.email, password: AGENT_OWNER.password }),
    })
    const payments = rpcTestClient(h.app, HOST, pair(cookieOf(login))).admin.paymentMethods
    const method = { code: "cod", name: "Cash", handlerCode: "cashOnDelivery", handlerArgs: {} }
    expect((await payments.create.$post({ json: method })).status).toBe(200)
    const move = { code: "cod", channelIds: ["chn_wholesale"] }
    expect((await payments.setChannels.$post({ json: move })).status).toBe(200)

    // Bound to the main channel only, while the method is offered only in wholesale.
    await addAdmin(h.sqlite, {
      code: "main_settings",
      email: "main@example.com",
      password: "main-settings-1",
      permissions: ["agent:use", "settings:read", "settings:write"],
    })
    const loginBody = { email: "main@example.com", password: "main-settings-1" }
    expect((await h.call("auth/login", loginBody)).status).toBe(200)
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
