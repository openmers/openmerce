import { describe, expect, it, vi } from "vitest"
import type { QueueBinding, WaitUntil } from "./bindings"
import { createEnqueue } from "./queue"

function fakeQueue(fail = false) {
  const sent: unknown[] = []
  const queue: QueueBinding = {
    async send(message) {
      if (fail) throw new Error("queue down")
      sent.push(message)
    },
  }
  return { queue, sent }
}

function collector(): { waitUntil: WaitUntil; promises: Promise<unknown>[] } {
  const promises: Promise<unknown>[] = []
  return { waitUntil: (p) => promises.push(p), promises }
}

describe("createEnqueue", () => {
  it("sends the nudge through the Queues binding", async () => {
    const { queue, sent } = fakeQueue()
    const { waitUntil, promises } = collector()
    await createEnqueue({ queue, waitUntil, run: async () => {} })({
      type: "job",
      payload: { id: 1 },
    })
    expect(sent).toEqual([{ type: "job", payload: { id: 1 } }])
    expect(promises).toEqual([])
  })

  it("falls back to waitUntil when the queue send fails", async () => {
    const { queue } = fakeQueue(true)
    const { waitUntil, promises } = collector()
    const run = vi.fn(async () => {})
    const log = vi.fn()
    await createEnqueue({ queue, waitUntil, run, log })({ type: "job" })
    expect(run).toHaveBeenCalledOnce()
    expect(promises).toHaveLength(1)
    expect(log).toHaveBeenCalledOnce()
  })

  it("runs the consumer in waitUntil without a queue and resolves before it finishes", async () => {
    const { waitUntil, promises } = collector()
    let release: () => void = () => {}
    const run = () => new Promise<void>((resolve) => (release = resolve))
    await createEnqueue({ waitUntil, run })({ type: "job" })
    expect(promises).toHaveLength(1)
    release()
    await promises[0]
  })

  it("logs a failing background tick instead of leaking a rejection", async () => {
    const { waitUntil, promises } = collector()
    const log = vi.fn()
    await createEnqueue({
      waitUntil,
      run: async () => {
        throw new Error("tick failed")
      },
      log,
    })({ type: "job" })
    await expect(promises[0]).resolves.toBeUndefined()
    expect(log).toHaveBeenCalledOnce()
  })

  it("resolves when nothing is bound; the scheduled sweep picks the row up", async () => {
    await expect(createEnqueue({})({ type: "job" })).resolves.toBeUndefined()
  })
})
