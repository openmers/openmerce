import { sql } from "drizzle-orm"
import { afterEach, describe, expect, it } from "vitest"
import { createD1 } from "./d1"
import { createFakeD1, type FakeD1 } from "./fakeD1"

let fake: FakeD1 | undefined

afterEach(() => {
  fake?.close()
  fake = undefined
})

function fakeD1(options?: Parameters<typeof createFakeD1>[0]): FakeD1 {
  fake = createFakeD1(options)
  return fake
}

describe("createD1", () => {
  it("writes and reads through the Drizzle D1 instance", async () => {
    const { binding } = fakeD1()
    const { db } = createD1(binding)
    await db.run(sql`insert into widget (name) values ('a')`)
    const rows = await db.all<{ name: string }>(sql`select name from widget`)
    expect(rows).toEqual([{ name: "a" }])
  })

  it("opens a read session when the binding has the Sessions API and reports its bookmark", async () => {
    const { binding, state } = fakeD1({ withSession: true })
    const handles = createD1(binding, { bookmark: "bm-from-previous" })
    // A malformed bookmark (client-controlled) never reaches `withSession`.
    expect(state.sessionConstraints).toEqual(["first-unconstrained"])
    expect(handles.bookmark).toBe("bm-from-previous")

    const rows = await handles.readDb.all<{ hits: number }>(sql`select hits from counter`)
    expect(rows).toEqual([{ hits: 0 }])
    expect(handles.collectBookmark()).toBe("bm-1")
  })

  it("resumes the read session from a well-formed bookmark", () => {
    const { binding, state } = fakeD1({ withSession: true })
    const bookmark = "00000085-0000024c-00004c6d-8e61117bf38d7adb71b934ebbf891683"
    createD1(binding, { bookmark })
    expect(state.sessionConstraints).toEqual([bookmark])
  })

  it("falls back to the primary handle when the binding has no Sessions API", async () => {
    const { binding, state } = fakeD1()
    const handles = createD1(binding)
    expect(state.sessionConstraints).toEqual([])
    expect(handles.readDb).toBe(handles.db)
    expect(await handles.readDb.all<{ hits: number }>(sql`select hits from counter`)).toEqual([
      { hits: 0 },
    ])
    expect(handles.collectBookmark()).toBeUndefined()
  })
})
