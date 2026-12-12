import { RpcError } from "@openmers/contract"
import { openTestDb } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { createNodePlatform } from "../platform/node"
import { openNodeSqlite } from "../platform/node/sqlite"
import { type IdempotencyScope, withIdempotency } from "./idempotency"

const NOW = 1_700_000_000_000
const scope: IdempotencyScope = { actorType: "customer", actorId: 1, key: "key-12345678" }

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

function context() {
  const file = openTestDb({ file: true })
  const platform = createNodePlatform({
    sqlite: openNodeSqlite(file.path),
    now: () => NOW,
    kek: "test-kek",
  })
  closers.push(() => {
    platform.close()
    file.close()
  })
  return { platform, reqHeaders: new Headers(), now: NOW }
}

async function caught(promise: Promise<unknown>): Promise<RpcError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(RpcError)
  return error as RpcError
}

describe("withIdempotency", () => {
  it("stores a success and replays it without running again", async () => {
    const ctx = context()
    let runs = 0
    const run = async () => ({ n: ++runs })
    expect(await withIdempotency(ctx, scope, { a: 1 }, run)).toEqual({ n: 1 })
    expect(await withIdempotency(ctx, scope, { a: 1 }, run)).toEqual({ n: 1 })
    expect(runs).toBe(1)
  })

  it("replays a run error identically on the second call", async () => {
    const ctx = context()
    let runs = 0
    const run = async () => {
      runs += 1
      throw new RpcError("NOT_FOUND", { message: "missing thing" })
    }
    const first = await caught(withIdempotency(ctx, scope, { a: 1 }, run))
    const second = await caught(withIdempotency(ctx, scope, { a: 1 }, run))
    expect(runs).toBe(1)
    expect({ code: second.code, message: second.message, status: second.status }).toEqual({
      code: first.code,
      message: first.message,
      status: first.status,
    })
    expect(second.code).toBe("NOT_FOUND")
  })

  it("stores an unexpected error as INTERNAL", async () => {
    const ctx = context()
    const run = async () => {
      throw new Error("boom")
    }
    await expect(withIdempotency(ctx, scope, {}, run)).rejects.toThrow("boom")
    expect((await caught(withIdempotency(ctx, scope, {}, run))).code).toBe("INTERNAL")
  })

  it("rejects a key whose row is still in progress with CONFLICT", async () => {
    const ctx = context()
    // A first call still running leaves the row `in_progress` with the same body hash.
    let release = () => {}
    const pending = withIdempotency(
      ctx,
      scope,
      { a: 1 },
      () => new Promise<void>((resolve) => (release = resolve)),
    )
    let ran = false
    const error = await caught(
      withIdempotency(ctx, scope, { a: 1 }, async () => {
        ran = true
      }),
    )
    expect(error.code).toBe("CONFLICT")
    expect(ran).toBe(false)
    release()
    await pending
  })

  it("rejects the same key with a different body as IDEMPOTENCY_MISMATCH", async () => {
    const ctx = context()
    await withIdempotency(ctx, scope, { a: 1 }, async () => "ok")
    const error = await caught(withIdempotency(ctx, scope, { a: 2 }, async () => "ok"))
    expect(error.code).toBe("IDEMPOTENCY_MISMATCH")
  })

  // Known edge: if run() succeeds but save(200) throws, the catch stores the failure as INTERNAL
  // and later replays report INTERNAL although the side effects happened.
  it.todo("a save(200) failure after a successful run is not recorded as INTERNAL")
})
