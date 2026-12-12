import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { createDefaultChannel } from "../channels/createDefaultChannel"
import { insertChannel } from "../channels/queries/insertChannel"
import { ensureDefaultTheme } from "./ensureDefaultTheme"

const NOW = 1_700_000_000_000

describeOnTargets("ensureDefaultTheme", (getDb) => {
  /** Default channel (already seeded by createDefaultChannel) plus a bare second channel. */
  const setup = async () => {
    const conn = getDb()
    const p = sqlitePlatform(conn)
    await createDefaultChannel(p, { publicId: "chn_main", code: "main" }, NOW)
    await insertChannel(
      p,
      {
        publicId: "chn_second",
        code: "second",
        defaultCurrency: "USD",
        currencies: ["USD"],
        defaultLang: "en",
        langs: ["en"],
        timezone: "UTC",
      },
      NOW,
    )
    const count = (table: string) =>
      (conn.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
    const counts = () => ({
      themes: count("themes"),
      builds: count("theme_builds"),
      settings: count("theme_settings"),
      pointers: count("channel_themes"),
    })
    return { conn, p, counts }
  }

  it("returns the existing pointer unchanged when the channel already has one", async () => {
    const { p, counts } = await setup()
    const before = counts()
    const first = await ensureDefaultTheme(p, "chn_main", NOW + 1)
    expect(first).toEqual({ themePublicId: expect.any(String), buildPublicId: expect.any(String) })
    expect(counts()).toEqual(before)
  })

  it("reuses the built-in theme and its ready build for a second channel", async () => {
    const { conn, p, counts } = await setup()
    const main = await ensureDefaultTheme(p, "chn_main", NOW)
    const second = await ensureDefaultTheme(p, "chn_second", NOW + 1)
    expect(second).toEqual(main)
    expect(counts()).toEqual({ themes: 1, builds: 1, settings: 2, pointers: 2 })
    const pointer = conn
      .prepare(
        `SELECT ct.previous_build_id AS previous, ct.published_at AS publishedAt FROM channel_themes ct
         JOIN channels c ON c.id = ct.channel_id WHERE c.public_id = 'chn_second'`,
      )
      .get()
    expect(pointer).toEqual({ previous: null, publishedAt: NOW + 1 })
  })

  it("is idempotent on repeated calls", async () => {
    const { p, counts } = await setup()
    const first = await ensureDefaultTheme(p, "chn_second", NOW)
    const again = await ensureDefaultTheme(p, "chn_second", NOW + 5)
    expect(again).toEqual(first)
    expect(counts()).toEqual({ themes: 1, builds: 1, settings: 2, pointers: 2 })
  })

  it("returns null for an unknown channel", async () => {
    const { p, counts } = await setup()
    const before = counts()
    expect(await ensureDefaultTheme(p, "chn_missing", NOW)).toBeNull()
    expect(counts()).toEqual(before)
  })
})
