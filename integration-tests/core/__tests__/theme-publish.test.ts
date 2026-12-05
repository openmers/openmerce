import {
  createDefaultChannel,
  publishBuild,
  publishSettings,
  rollback,
  saveDraft,
  themeState,
} from "@openmers/core"
import { themeBuilds } from "@openmers/db"
import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import type { Platform } from "../../../packages/core/src/platform"
import { testPlatform } from "./helpers"

const NOW = 1_700_000_000_000
const ACTOR = { type: "admin" as const, id: 1 }

async function setup(getDb: () => Parameters<typeof testPlatform>[0]) {
  const conn = getDb()
  const p = testPlatform(conn)
  conn
    .prepare(
      `INSERT INTO admin_users (id, public_id, name, email, status, created_at, updated_at)
       VALUES (1, 'adm_theme00001', 'Admin', 'theme@example.com', 'active', ?, ?)`,
    )
    .run(NOW, NOW)
  await createDefaultChannel(p, { publicId: "chn_main", code: "main" }, NOW)
  const state = await themeState(p, 1)
  return { conn, p, state }
}

/** Adds a build of the channel's theme in the given state (the build pipeline is out of scope). */
async function addBuild(
  p: Pick<Platform, "db">,
  publicId: string,
  state: "queued" | "building" | "ready" | "failed",
  themeId = 1,
) {
  await p.db.insert(themeBuilds).values({
    publicId,
    themeId,
    commitSha: `sha-${publicId}`,
    state,
    shellVersion: "1.0.0",
    createdAt: NOW,
    finishedAt: state === "ready" ? NOW : null,
  })
  return themeId
}

function auditCount(db: Parameters<typeof testPlatform>[0], action: string): number {
  return db.prepare("SELECT count(*) FROM audit_log WHERE action = ?").pluck().get(action) as number
}

describeOnTargets("theme storage", (getDb) => {
  it("a fresh channel has the built-in theme published with empty settings", async () => {
    const { state } = await setup(getDb)
    expect(state.theme).toMatchObject({ name: "Default", source: "builtin", status: "active" })
    expect(state.publishedBuild).toMatchObject({ state: "ready", commitSha: "builtin" })
    expect(state.previousBuild).toBeNull()
    expect(state.settings).toEqual({ draft: null, published: {}, version: 0 })
  })

  it("saveDraft leaves published settings alone and writes an audit row", async () => {
    const { p, conn, state } = await setup(getDb)
    const result = await saveDraft(
      p,
      {
        channelId: 1,
        themePublicId: state.theme?.id ?? "",
        settings: { color: "#ff0000" },
        expectedVersion: 0,
        actor: ACTOR,
      },
      NOW,
    )
    expect(result).toEqual({ version: 1 })
    const after = await themeState(p, 1)
    expect(after.settings.draft).toEqual({ color: "#ff0000" })
    expect(after.settings.published).toEqual({})
    expect(auditCount(conn, "themes:settings.save_draft")).toBe(1)
  })

  it("publishSettings copies the draft over the published settings", async () => {
    const { p, state } = await setup(getDb)
    await saveDraft(
      p,
      {
        channelId: 1,
        themePublicId: state.theme?.id ?? "",
        settings: { color: "#00ff00" },
        expectedVersion: 0,
        actor: ACTOR,
      },
      NOW,
    )
    const result = await publishSettings(
      p,
      { channelId: 1, themePublicId: state.theme?.id ?? "", expectedVersion: 1, actor: ACTOR },
      NOW,
    )
    expect(result).toEqual({ version: 2 })
    const after = await themeState(p, 1)
    expect(after.settings.published).toEqual({ color: "#00ff00" })
  })

  it("a stale version is CONFLICT on both save and publish", async () => {
    const { p, state } = await setup(getDb)
    await expect(
      saveDraft(
        p,
        {
          channelId: 1,
          themePublicId: state.theme?.id ?? "",
          settings: { color: "red" },
          expectedVersion: 5,
          actor: ACTOR,
        },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" })
    await expect(
      publishSettings(
        p,
        { channelId: 1, themePublicId: state.theme?.id ?? "", expectedVersion: 5, actor: ACTOR },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" })
  })

  it("rejects invalid or oversized settings documents", async () => {
    const { p, state } = await setup(getDb)
    const base = { channelId: 1, themePublicId: state.theme?.id ?? "", actor: ACTOR }
    await expect(
      saveDraft(p, { ...base, settings: { blob: "x".repeat(65 * 1024) }, expectedVersion: 0 }, NOW),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      saveDraft(
        p,
        { ...base, settings: [] as unknown as Record<string, unknown>, expectedVersion: 0 },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })

  it("publishBuild rejects a non-ready build", async () => {
    const { p } = await setup(getDb)
    await addBuild(p, "thb_building0001", "building")
    await expect(
      publishBuild(
        p,
        { channelId: 1, buildPublicId: "thb_building0001", expectedVersion: 0, actor: ACTOR },
        NOW,
      ),
    ).rejects.toMatchObject({ code: "BUILD_NOT_READY" })
    expect((await themeState(p, 1)).publishedBuild?.commitSha).toBe("builtin")
  })

  it("publish then rollback swaps to the previous build and audits both", async () => {
    const { p, conn, state } = await setup(getDb)
    const original = state.publishedBuild?.id ?? ""
    await addBuild(p, "thb_ready000001", "ready")
    const published = await publishBuild(
      p,
      { channelId: 1, buildPublicId: "thb_ready000001", expectedVersion: 0, actor: ACTOR },
      NOW,
    )
    expect(published).toEqual({ version: 1 })
    let after = await themeState(p, 1)
    expect(after.publishedBuild?.id).toBe("thb_ready000001")
    expect(after.previousBuild?.id).toBe(original)

    await rollback(p, { channelId: 1, actor: ACTOR }, NOW)
    after = await themeState(p, 1)
    expect(after.publishedBuild?.id).toBe(original)
    expect(after.previousBuild?.id).toBe("thb_ready000001")
    expect(auditCount(conn, "themes:publish_build")).toBe(1)
    expect(auditCount(conn, "themes:rollback")).toBe(1)
  })

  it("rollback without a previous build errors", async () => {
    const { p } = await setup(getDb)
    await expect(rollback(p, { channelId: 1, actor: ACTOR }, NOW)).rejects.toMatchObject({
      code: "NO_PREVIOUS_BUILD",
    })
  })
})
