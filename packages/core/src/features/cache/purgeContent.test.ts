import { describe, expect, it } from "vitest"
import { CachePurgeError, purgeContent } from "./purgeContent"

type Attempt = { tags: readonly string[]; ok: boolean }

function fakePurge(attempts: Attempt[]) {
  const calls: string[][] = []
  return {
    calls,
    purge: async (tags: readonly string[]) => {
      calls.push([...tags])
      const attempt = attempts.shift()
      if (!attempt?.ok) throw new Error("purge endpoint is down")
    },
  }
}

describe("purgeContent", () => {
  it("purges the tags once and stops when the tagged purge succeeds", async () => {
    const fake = fakePurge([{ tags: ["product:prd_1"], ok: true }])
    await purgeContent(fake.purge, ["product:prd_1", "product:prd_1"])
    expect(fake.calls).toEqual([["product:prd_1"]])
  })

  it("falls back to a full purge (empty tag list) when tags fail", async () => {
    const fake = fakePurge([
      { tags: ["product:prd_1"], ok: false },
      { tags: [], ok: true },
    ])
    await purgeContent(fake.purge, ["product:prd_1"])
    expect(fake.calls).toEqual([["product:prd_1"], []])
  })

  it("throws after both the tagged and the full purge fail", async () => {
    const fake = fakePurge([
      { tags: ["shell"], ok: false },
      { tags: [], ok: false },
    ])
    const failure = await purgeContent(fake.purge, ["shell"]).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(CachePurgeError)
    expect((failure as CachePurgeError).code).toBe("CACHE_PURGE_FAILED")
    expect((failure as CachePurgeError).tags).toEqual(["shell"])
    expect(fake.calls).toEqual([["shell"], []])
  })

  it("treats an empty tag list as a full purge and does not retry the same call", async () => {
    const failing = fakePurge([{ tags: [], ok: false }])
    await expect(purgeContent(failing.purge, [])).rejects.toBeInstanceOf(CachePurgeError)
    expect(failing.calls).toEqual([[]])

    const succeeding = fakePurge([{ tags: [], ok: true }])
    await purgeContent(succeeding.purge, [])
    expect(succeeding.calls).toEqual([[]])
  })
})
