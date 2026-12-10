import { createPage, LEGAL_PAGES_KEY } from "@openmers/core"
import { describe, expect, it } from "vitest"
import { harness } from "./catalogHarness"

const NOW = 1_700_000_000_000

type Harness = Awaited<ReturnType<typeof harness>>

function setMapping(h: Harness, value: Record<string, unknown>) {
  h.sqlite.write
    .prepare(
      `INSERT INTO settings (scope, scope_id, key, value, created_at, updated_at)
       VALUES ('channel', ?, ?, ?, ?, ?)`,
    )
    .run(h.channel.id, LEGAL_PAGES_KEY, JSON.stringify(value), NOW, NOW)
}

function adminCtx(h: Harness) {
  return {
    platform: h.platform,
    channel: h.channel,
    actor: { type: "admin" as const, id: 1, permissions: new Set<string>(["pages:write"]) },
    now: NOW,
    requestId: "req_pages",
    lang: "en",
  }
}

describe("shop catalog legal pages", () => {
  it("returns published role pages in role order with language fallback", async () => {
    const h = await harness()
    const terms = await createPage(adminCtx(h), {
      status: "published",
      translations: [{ lang: "en", title: "Terms", slug: "terms" }],
    })
    const returns = await createPage(adminCtx(h), {
      status: "published",
      translations: [
        { lang: "en", title: "Returns", slug: "returns" },
        { lang: "tr", title: "Iadeler", slug: "iadeler" },
      ],
    })
    setMapping(h, { returns: returns.publicId, terms: terms.publicId })

    const en = await h.call("legalPages", {})
    expect(en.status).toBe(200)
    expect(en.json).toEqual({
      items: [
        { role: "terms", title: "Terms", slug: "terms" },
        { role: "returns", title: "Returns", slug: "returns" },
      ],
    })

    const tr = await h.get("legal-pages", { "x-openmers-lang": "tr" })
    expect(tr.status).toBe(200)
    expect(((await tr.json()) as { items: { title: string }[] }).items[1]?.title).toBe("Iadeler")
  })

  it("leaves out a draft page and an unassigned role", async () => {
    const h = await harness()
    const draft = await createPage(adminCtx(h), {
      translations: [{ lang: "en", title: "Privacy", slug: "privacy" }],
    })
    setMapping(h, { privacy: draft.publicId })

    const res = await h.call("legalPages", {})
    expect(res.status).toBe(200)
    expect(res.json).toEqual({ items: [] })
  })
})
