import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { setSetting } from "../../settings"
import { NOW, pageHarness } from "../__testing__/harness"
import { createPage } from "../createPage"
import { updatePage } from "../updatePage"
import { LEGAL_PAGES_KEY, legalPagesSchema, legalSnapshot, resolveLegalPages } from "./legalRoles"

describeOnTargets("legal page roles", (getDb) => {
  it("returns an empty snapshot when no role is assigned", async () => {
    const s = await pageHarness(getDb())
    expect(await resolveLegalPages(s.p.db, s.channelA.id)).toEqual({})
    expect(await legalSnapshot({ platform: s.p, channel: s.channelA })).toEqual({})
  })

  it("reads and validates the channel role → page mapping", async () => {
    const s = await pageHarness(getDb())
    const terms = await createPage(s.ctx, { translations: [{ lang: "en", title: "Terms" }] })
    const privacy = await createPage(s.ctx, { translations: [{ lang: "en", title: "Privacy" }] })

    await setSetting(
      s.p,
      {
        scope: "channel",
        scopeId: s.channelA.id,
        key: LEGAL_PAGES_KEY,
        value: { terms: terms.publicId, privacy: privacy.publicId },
      },
      NOW,
      { type: "system" },
    )

    expect(await resolveLegalPages(s.p.db, s.channelA.id)).toEqual({
      terms: terms.publicId,
      privacy: privacy.publicId,
    })

    const snapshot = await legalSnapshot({ platform: s.p, channel: s.channelA })
    expect(snapshot).toEqual({
      terms: { pageId: terms.publicId, version: 0 },
      privacy: { pageId: privacy.publicId, version: 0 },
    })
    // A page write bumps its version, so the next snapshot records the new one.
    await updatePage(s.ctx, {
      publicId: terms.publicId,
      version: 0,
      translations: [{ lang: "en", title: "Terms", bodyMd: "new text" }],
      patch: {},
    })
    const updated = await legalSnapshot({ platform: s.p, channel: s.channelA })
    expect(updated.terms).toEqual({ pageId: terms.publicId, version: 1 })
  })

  it("prefers the channel mapping over the global one", async () => {
    const s = await pageHarness(getDb())
    const globalTerms = await createPage(s.ctx, { translations: [{ lang: "en", title: "Global" }] })
    const channelTerms = await createPage(s.ctx, {
      translations: [{ lang: "en", title: "Channel" }],
    })
    await setSetting(
      s.p,
      {
        scope: "global",
        scopeId: 0,
        key: LEGAL_PAGES_KEY,
        value: { terms: globalTerms.publicId },
      },
      NOW,
      { type: "system" },
    )
    await setSetting(
      s.p,
      {
        scope: "channel",
        scopeId: s.channelA.id,
        key: LEGAL_PAGES_KEY,
        value: { terms: channelTerms.publicId },
      },
      NOW,
      { type: "system" },
    )

    expect(await resolveLegalPages(s.p.db, s.channelA.id)).toEqual({
      terms: channelTerms.publicId,
    })
    expect((await legalSnapshot({ platform: s.p, channel: s.channelA })).terms?.pageId).toBe(
      channelTerms.publicId,
    )
    // A channel without its own row falls back to the global mapping.
    expect((await legalSnapshot({ platform: s.p, channel: s.channelB })).terms?.pageId).toBe(
      globalTerms.publicId,
    )
  })

  it("drops roles that point at a missing page", async () => {
    const s = await pageHarness(getDb())
    const live = await createPage(s.ctx, { translations: [{ lang: "en", title: "Live" }] })
    await setSetting(
      s.p,
      {
        scope: "channel",
        scopeId: s.channelA.id,
        key: LEGAL_PAGES_KEY,
        value: { terms: live.publicId, returns: "pg_0000000000" },
      },
      NOW,
      { type: "system" },
    )

    expect(await legalSnapshot({ platform: s.p, channel: s.channelA })).toEqual({
      terms: { pageId: live.publicId, version: 0 },
    })
  })

  it("ignores a stored mapping that no longer matches the schema", async () => {
    const s = await pageHarness(getDb())
    s.db
      .prepare(
        `INSERT INTO settings (scope, scope_id, key, value, created_at, updated_at)
         VALUES ('channel', ?, ?, ?, ?, ?)`,
      )
      .run(s.channelA.id, LEGAL_PAGES_KEY, JSON.stringify({ unknown: "pg_0000000000" }), NOW, NOW)

    expect(await resolveLegalPages(s.p.db, s.channelA.id)).toEqual({})
    expect(await legalSnapshot({ platform: s.p, channel: s.channelA })).toEqual({})
  })

  it("rejects ids that are not page public ids", () => {
    expect(legalPagesSchema.safeParse({ terms: "ord_0000000000" }).success).toBe(false)
    expect(legalPagesSchema.safeParse({ terms: "not-an-id" }).success).toBe(false)
    expect(legalPagesSchema.safeParse({ terms: "pg_0000000000" }).success).toBe(true)
    expect(legalPagesSchema.safeParse({ terms: null }).success).toBe(true)
  })
})
