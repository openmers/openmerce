import { channelThemes, themeBuilds } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { eq } from "drizzle-orm"
import { expect, it } from "vitest"
import { sqlitePlatform } from "../__testing__/sqlitePlatform"
import { createDefaultChannel } from "../channels/createDefaultChannel"
import { publishBuild } from "./publishBuild"
import { themeState } from "./queries/themeState"
import { rollback } from "./rollback"

const NOW = 1_700_000_000_000
const ACTOR = { type: "system" as const }

describeOnTargets("theme rollback", (getDb) => {
  /** Default channel with the built-in build replaced by `thb_new`, so the built-in one is previous. */
  const setup = async () => {
    const conn = getDb()
    const p = sqlitePlatform(conn)
    await createDefaultChannel(p, { publicId: "chn_main", code: "main" }, NOW)
    const original = (await themeState(p, 1)).publishedBuild?.id ?? ""
    await p.db.insert(themeBuilds).values({
      publicId: "thb_new",
      themeId: 1,
      commitSha: "sha-new",
      state: "ready",
      shellVersion: "1.0.0",
      createdAt: NOW,
      finishedAt: NOW,
    })
    await publishBuild(
      p,
      { channelId: 1, buildPublicId: "thb_new", expectedVersion: 0, actor: ACTOR },
      NOW,
    )
    const audits = () =>
      conn
        .prepare("SELECT entity_public_id, before, after FROM audit_log WHERE action = ?")
        .all("themes:rollback") as { entity_public_id: string; before: string; after: string }[]
    return { conn, p, original, audits }
  }

  it("swaps the pointer back and writes a themes:rollback row", async () => {
    const { p, original, audits } = await setup()
    expect(await rollback(p, { channelId: 1, actor: ACTOR }, NOW + 1)).toEqual({ ok: true })
    const state = await themeState(p, 1)
    expect(state.publishedBuild?.id).toBe(original)
    expect(state.previousBuild?.id).toBe("thb_new")
    const [row, ...rest] = audits()
    expect(rest).toEqual([])
    expect(row?.entity_public_id).toBe(original)
    expect(JSON.parse(row?.before ?? "null")).toEqual({ publishedBuildId: "thb_new" })
    expect(JSON.parse(row?.after ?? "null")).toEqual({
      publishedBuildId: original,
      previousBuildId: "thb_new",
    })
  })

  it("NOT_FOUND when the channel has no theme", async () => {
    const { p, audits } = await setup()
    await p.db.delete(channelThemes).where(eq(channelThemes.channelId, 1))
    await expect(rollback(p, { channelId: 1, actor: ACTOR }, NOW)).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
    expect(audits()).toEqual([])
  })

  it("NO_PREVIOUS_BUILD when nothing was published before", async () => {
    const { p, audits } = await setup()
    await p.db
      .update(channelThemes)
      .set({ previousBuildId: null })
      .where(eq(channelThemes.channelId, 1))
    await expect(rollback(p, { channelId: 1, actor: ACTOR }, NOW)).rejects.toMatchObject({
      code: "NO_PREVIOUS_BUILD",
    })
    expect(audits()).toEqual([])
  })

  it("BUILD_NOT_READY when the previous build is not ready or expired", async () => {
    const { p, original, audits } = await setup()
    const byId = eq(themeBuilds.publicId, original)
    await p.db.update(themeBuilds).set({ state: "failed" }).where(byId)
    await expect(rollback(p, { channelId: 1, actor: ACTOR }, NOW)).rejects.toMatchObject({
      code: "BUILD_NOT_READY",
    })
    await p.db.update(themeBuilds).set({ state: "ready", expiredAt: NOW }).where(byId)
    await expect(rollback(p, { channelId: 1, actor: ACTOR }, NOW)).rejects.toMatchObject({
      code: "BUILD_NOT_READY",
    })
    expect((await themeState(p, 1)).publishedBuild?.id).toBe("thb_new")
    expect(audits()).toEqual([])
  })

  it("CONFLICT when the pointer moves between the read and the swap", async () => {
    const { conn, p, audits } = await setup()
    const other = await p.db
      .insert(themeBuilds)
      .values({
        publicId: "thb_other",
        themeId: 1,
        commitSha: "sha-other",
        state: "ready",
        shellVersion: "1.0.0",
        createdAt: NOW,
        finishedAt: NOW,
      })
      .returning({ id: themeBuilds.id })
    // A concurrent publish lands right before the conditional swap.
    const racing = {
      ...p,
      atomic: async (stmts: Parameters<typeof p.atomic>[0]) => {
        conn
          .prepare("UPDATE channel_themes SET theme_build_id = ? WHERE channel_id = 1")
          .run(other[0]?.id)
        return p.atomic(stmts)
      },
    }
    await expect(rollback(racing, { channelId: 1, actor: ACTOR }, NOW)).rejects.toMatchObject({
      code: "CONFLICT",
    })
    expect((await themeState(p, 1)).publishedBuild?.id).toBe("thb_other")
    expect(audits()).toEqual([])
  })
})
