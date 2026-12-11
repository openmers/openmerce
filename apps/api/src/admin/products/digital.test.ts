import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Hono } from "hono"
import { afterEach, describe, expect, it } from "vitest"
import type { AppEnv } from "../../http/env"
import { mountLocalStorage } from "../../http/storageRoute"
import { localStorage } from "../../platform/node/localStorage"
import {
  admin,
  commerceHarness,
  type Harness,
  NOW,
  paidEvent,
  signedIn,
  WEBHOOK_SECRET,
} from "../../shop/checkout/testHarness"

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

const PDF = new TextEncoder().encode("%PDF-1.7\n% test file\n")

/** Admin uploads a confirmed private PDF; returns its media id and storage key. */
async function uploadPdf(h: Harness, a: Awaited<ReturnType<typeof admin>>) {
  const t = await a.call("admin/media/create", {
    mime: "application/pdf",
    bytes: PDF.byteLength,
    bucket: "private",
  })
  expect(t.status).toBe(200)
  const key = decodeURIComponent(new URL(t.json.uploadUrl).pathname.slice(1))
  expect(key).toMatch(/^private\/media\/.+\.pdf$/)
  await h.storage.put(key, PDF)
  const confirmed = await a.call("admin/media/confirm", { id: t.json.id })
  expect(confirmed.json).toMatchObject({ status: "ready", width: null, height: null })
  return { mediaId: t.json.id as string, key }
}

describe("admin digital files", () => {
  it("attaches a private file, serves it only through the entitlement claim, then removes it", async () => {
    const h = await commerceHarness(closers)
    const a = await admin(h)
    const variantId = h.variant

    // boundary checks: a PDF never goes public, oversized files and path-like names are refused
    const publicPdf = { mime: "application/pdf", bytes: PDF.byteLength, bucket: "public" }
    expect((await a.call("admin/media/create", publicPdf)).status).toBe(400)
    const huge = { mime: "application/pdf", bytes: 101 * 1024 * 1024, bucket: "private" }
    expect((await a.call("admin/media/create", huge)).status).toBe(400)

    const { mediaId, key } = await uploadPdf(h, a)
    const bad = await a.call("admin/products/digital/attach", {
      variantId,
      mediaId,
      label: "../manual.pdf",
    })
    expect(bad.status).toBe(400)

    // a public media item cannot become a download
    h.run("UPDATE media SET bucket = 'public' WHERE public_id = ?", mediaId)
    const attachPublic = { variantId, mediaId, label: "Manual.pdf" }
    expect((await a.call("admin/products/digital/attach", attachPublic)).status).toBe(404)
    h.run("UPDATE media SET bucket = 'private' WHERE public_id = ?", mediaId)

    const attached = await a.call("admin/products/digital/attach", attachPublic)
    expect(attached.json).toEqual({ ok: true, version: 1 })
    const listed = await a.call("admin/products/digital/list", { variantId })
    expect(listed.json.items).toEqual([
      {
        mediaId,
        label: "Manual.pdf",
        version: 1,
        mime: "application/pdf",
        bytes: PDF.byteLength,
        createdAt: NOW,
      },
    ])
    expect(JSON.stringify(listed.json)).not.toContain("private/")

    // buyer: only the entitlement-checked claim returns a (signed) link
    const jane = await signedIn(h, "jane@example.com")
    await jane.call("shop/cart/addLine", { variant: variantId, quantity: 1 })
    const r = await jane.call(
      "shop/checkout/reserve",
      { paymentMethod: "card", email: "jane@example.com" },
      { "idempotency-key": "digital-files-0001" },
    )
    await h.webhook(
      "card",
      await h.fake.request(paidEvent(r.json.reservation, 1000), WEBHOOK_SECRET),
    )
    const back = await jane.call("shop/checkout/return", { reservation: r.json.reservation })
    const downloads = await jane.call("shop/downloads/list", { orderId: back.json.order.id })
    expect(downloads.json.items).toMatchObject([{ label: "Manual.pdf" }])
    const id = downloads.json.items[0].id as string
    expect((await h.client().call("shop/downloads/claim", { id })).status).toBe(401)
    const claim = await jane.call("shop/downloads/claim", { id })
    expect(claim.json.url).toContain(key)

    // another channel's media is not attachable
    h.run(
      "DELETE FROM media_channels WHERE media_id = (SELECT id FROM media WHERE public_id = ?)",
      mediaId,
    )
    expect((await a.call("admin/products/digital/attach", attachPublic)).status).toBe(404)

    const removed = await a.call("admin/products/digital/remove", { variantId, mediaId })
    expect(removed.json).toEqual({ ok: true })
    expect((await a.call("admin/products/digital/list", { variantId })).json.items).toEqual([])
    expect((await a.call("admin/products/digital/remove", { variantId, mediaId })).status).toBe(404)

    // both writes land in the audit log; the failed attempts above wrote none
    const auditRows = h.sqlite.write
      .prepare(
        `SELECT action, entity_type, before, after FROM audit_log
         WHERE entity_public_id = ? AND action = 'products:write' ORDER BY seq`,
      )
      .all(variantId) as { action: string; entity_type: string; before: string; after: string }[]
    expect(auditRows.map((row) => row.entity_type)).toEqual(["product_variant", "product_variant"])
    expect(JSON.parse(auditRows[0]?.after ?? "{}")).toEqual({
      mediaId,
      label: "Manual.pdf",
      version: 1,
    })
    expect(JSON.parse(auditRows[1]?.before ?? "{}")).toEqual({ mediaId })
    // the buyer's entitlement keeps its file
    expect((await jane.call("shop/downloads/claim", { id })).status).toBe(200)
  })

  it("the storage route never serves a private key by its plain URL", async () => {
    const dir = await mkdtemp(join(tmpdir(), "om-digital-"))
    closers.push(() => void rm(dir, { recursive: true, force: true }))
    const storage = localStorage({ dir, baseUrl: "http://api.test", secret: "test-secret" })
    const app = new Hono<AppEnv>()
    mountLocalStorage(app, storage, () => NOW)
    const key = "private/media/abc123.pdf"
    await storage.put(key, PDF)

    const path = (url: string) => {
      const u = new URL(url)
      return `${u.pathname}${u.search}`
    }
    expect((await app.request(path(storage.url(key)))).status).toBe(403)
    const forged = `${path(storage.url(key))}?expires=${NOW + 60_000}&sig=${"0".repeat(64)}`
    expect((await app.request(forged)).status).toBe(403)
    const signed = await storage.signedUrl(key, { method: "GET", expiresIn: 60, now: NOW })
    const ok = await app.request(path(signed))
    expect(ok.status).toBe(200)
    expect(ok.headers.get("cache-control")).toBe("private, no-store")
    expect(ok.headers.get("content-type")).toBe("application/pdf")
  })
})
