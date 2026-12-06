import { afterEach, describe, expect, it } from "vitest"
import { D1_BATCH_LIMIT, d1Atomic, d1Batch } from "./atomic"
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

function widget(name: string) {
  return { sql: "insert into widget (name) values (?)", params: [name] }
}

function names({ sqlite }: FakeD1): string[] {
  return (sqlite.prepare("select name from widget order by id").all() as { name: string }[]).map(
    (r) => r.name,
  )
}

describe("d1Atomic", () => {
  it("sends every statement in one batch and returns meta.changes in order", async () => {
    const db = fakeD1()
    const result = await d1Atomic(db.binding)([
      widget("a"),
      widget("b"),
      { sql: "update counter set hits = hits + 1 where id = 1", params: [] },
      // Conditional statement that matches nothing: reports 0 instead of failing.
      { sql: "update counter set hits = hits + 1 where id = 2", params: [] },
    ])
    expect(result).toEqual([1, 1, 1, 0])
    expect(db.state.batchCalls).toHaveLength(1)
    expect(db.state.batchCalls[0]).toHaveLength(4)
    expect(names(db)).toEqual(["a", "b"])
  })

  it("propagates a failing statement and rolls the whole batch back", async () => {
    const db = fakeD1({ failSql: /update counter/ })
    const run = d1Atomic(db.binding)([
      widget("a"),
      { sql: "update counter set hits = hits + 1 where id = 1", params: [] },
    ])
    await expect(run).rejects.toThrow(/statement failed/)
    expect(names(db)).toEqual([])
  })

  it("throws when D1 reports a failed statement without rejecting", async () => {
    const db = fakeD1({ reportFailure: /insert into widget/ })
    await expect(d1Atomic(db.binding)([widget("a")])).rejects.toThrow(/statement 0 failed/)
  })

  it("refuses a batch above the statement cap before calling D1", async () => {
    const db = fakeD1()
    const statements = Array.from({ length: D1_BATCH_LIMIT + 1 }, (_, i) => widget(`w${i}`))
    await expect(d1Atomic(db.binding)(statements)).rejects.toThrow(
      new RegExp(`at most ${D1_BATCH_LIMIT} statements`),
    )
    expect(db.state.batchCalls).toEqual([])
  })

  it("treats an empty batch as a no-op", async () => {
    const db = fakeD1()
    expect(await d1Atomic(db.binding)([])).toEqual([])
    expect(db.state.batchCalls).toEqual([])
  })
})

describe("d1Batch", () => {
  it("returns rows per statement in query order", async () => {
    const db = fakeD1()
    db.sqlite.prepare("insert into widget (name) values ('a'), ('b')").run()
    const rows = await d1Batch(db.binding)([
      { sql: "select name from widget order by id", params: [] },
      { sql: "select hits from counter where id = 1", params: [] },
      { sql: "select name from widget where id = 99", params: [] },
    ])
    expect(rows).toEqual([[{ name: "a" }, { name: "b" }], [{ hits: 0 }], []])
    expect(db.state.batchCalls).toHaveLength(1)
  })

  it("propagates a statement error", async () => {
    const db = fakeD1({ failSql: /counter/ })
    await expect(
      d1Batch(db.binding)([
        { sql: "select name from widget", params: [] },
        { sql: "select hits from counter", params: [] },
      ]),
    ).rejects.toThrow(/statement failed/)
  })
})
