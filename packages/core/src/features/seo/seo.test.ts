import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { count, seoHarness, targetOf } from "./__testing__/harness"
import { createRedirect } from "./createRedirect"
import { deleteRedirect } from "./deleteRedirect"
import { importRedirects } from "./importRedirects"
import { listRedirects } from "./listRedirects"
import { lookupRedirect } from "./lookupRedirect"
import { normalizePath } from "./normalizePath"

describeOnTargets("redirect admin", (getDb) => {
  it("normalizes paths and rejects scheme, host, query, fragment and long input", () => {
    expect(normalizePath("/old/")).toBe("/old")
    expect(normalizePath("/a%20b")).toBe("/a%20b")
    expect(normalizePath("/")).toBe("/")
    expect(normalizePath(" /x/ ")).toBe("/x")
    for (const bad of [
      "",
      "old",
      "//host/x",
      "https://x/y",
      "/x?y",
      "/x#y",
      `/${"a".repeat(500)}`,
    ]) {
      expect(() => normalizePath(bad)).toThrowError()
    }
  })

  it("collapses chains: A->B then B->C makes A->C", async () => {
    const s = await seoHarness(getDb())
    await createRedirect(s.ctx, { fromPath: "/a", toPath: "/b" })
    await createRedirect(s.ctx, { fromPath: "/b", toPath: "/c" })

    expect(targetOf(s.db, "/a")).toBe("/c")
    expect(targetOf(s.db, "/b")).toBe("/c")

    // A new target that is itself a source resolves to that source's target.
    await createRedirect(s.ctx, { fromPath: "/d", toPath: "/a" })
    expect(targetOf(s.db, "/d")).toBe("/c")
    expect(count(s.db, "audit_log")).toBe(3)
  })

  it("rejects an existing source, a self redirect and an invalid status", async () => {
    const s = await seoHarness(getDb())
    await createRedirect(s.ctx, { fromPath: "/a", toPath: "/b", status: 302 })
    await expect(createRedirect(s.ctx, { fromPath: "/a", toPath: "/c" })).rejects.toMatchObject({
      code: "CONFLICT",
    })
    await expect(createRedirect(s.ctx, { fromPath: "/x", toPath: "/x" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
    await expect(
      createRedirect(s.ctx, { fromPath: "/y", toPath: "/z", status: 307 as 301 }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })

  it("looks up one path within the channel only", async () => {
    const s = await seoHarness(getDb())
    await createRedirect(s.ctx, { fromPath: "/old", toPath: "/new", status: 302 })
    expect(await lookupRedirect(s.ctx, "/old/")).toEqual({ to: "/new", status: 302 })
    expect(await lookupRedirect(s.ctx, "/missing")).toBeNull()
    expect(await lookupRedirect(s.ctx, "/old?x")).toBeNull()
    const other = { ...s.ctx, channel: s.channelB }
    expect(await lookupRedirect(other, "/old")).toBeNull()
  })

  it("lists, filters and deletes a redirect", async () => {
    const s = await seoHarness(getDb())
    await createRedirect(s.ctx, { fromPath: "/one", toPath: "/x" })
    await createRedirect(s.ctx, { fromPath: "/two", toPath: "/y" })

    const all = await listRedirects(s.ctx, { limit: 10 })
    expect(all.items.map((item) => item.fromPath).sort()).toEqual(["/one", "/two"])
    const filtered = await listRedirects(s.ctx, { limit: 10, q: "on" })
    expect(filtered.items.map((item) => item.fromPath)).toEqual(["/one"])

    await deleteRedirect(s.ctx, { fromPath: "/one" })
    expect(targetOf(s.db, "/one")).toBeUndefined()
    await expect(deleteRedirect(s.ctx, { fromPath: "/one" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
    expect(count(s.db, "audit_log")).toBe(3)
  })

  it("imports with per-row created/skipped results", async () => {
    const s = await seoHarness(getDb())
    const result = await importRedirects(s.ctx, [
      { fromPath: "/a", toPath: "/b" },
      { fromPath: "/a", toPath: "/c" },
      { fromPath: "bad", toPath: "/d" },
    ])
    expect(result.created).toBe(1)
    expect(result.skipped).toBe(2)
    expect(result.items.map((item) => item.status)).toEqual(["created", "skipped", "skipped"])
    expect(s.db.prepare("SELECT source FROM redirects WHERE from_path = '/a'").pluck().get()).toBe(
      "import",
    )
  })
})
