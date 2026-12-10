import { afterEach, describe, expect, it, vi } from "vitest"
import type { JobContext, OutboxJob } from "./types"
import { unconsumedEventHandlers } from "./unconsumed"

describe("unconsumedEventHandlers", () => {
  afterEach(() => vi.restoreAllMocks())

  it("acknowledges every topic and logs only the dead-letter ids", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    const job = {
      payload: { outbox_id: 7, topic: "x.y", error: "secret@example.com" },
    } as unknown as OutboxJob
    for (const handler of Object.values(unconsumedEventHandlers)) {
      await expect(handler(job, {} as JobContext)).resolves.toBeUndefined()
    }
    expect(log).toHaveBeenCalledTimes(1)
    const line = log.mock.calls.flat().join(" ")
    expect(line).toContain("7")
    expect(line).not.toContain("secret@example.com")
  })
})
