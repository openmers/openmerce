import { describe, expect, it } from "vitest"
import { composeJobHandlers } from "./compose"
import type { JobContext, OutboxJob } from "./types"

const job: OutboxJob = {
  id: 1,
  publicId: "evt_1",
  kind: "event",
  topic: "demo",
  payload: {},
  appInstallationId: null,
  attempts: 0,
}
const ctx = {} as JobContext

describe("composeJobHandlers", () => {
  it("runs every handler of a shared topic in argument order", async () => {
    const ran: string[] = []
    const handlers = composeJobHandlers(
      { demo: () => void ran.push("a") },
      { demo: () => void ran.push("b") },
    )
    await handlers.demo?.(job, ctx)
    expect(ran).toEqual(["a", "b"])
  })

  it("still runs later handlers when one throws, then rethrows the first error", async () => {
    const ran: string[] = []
    const handlers = composeJobHandlers(
      {
        demo: () => {
          ran.push("a")
          throw new Error("boom")
        },
      },
      { demo: () => void ran.push("b") },
    )
    await expect(handlers.demo?.(job, ctx)).rejects.toThrow("boom")
    expect(ran).toEqual(["a", "b"])
  })
})
