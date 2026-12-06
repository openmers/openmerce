import type { Enqueue } from "@openmers/core"
import type { QueueBinding, WaitUntil } from "./bindings"

export type EnqueueOptions = {
  /** Queues binding; its consumer runs the same `runBatch` as the self-host poller. */
  queue?: QueueBinding
  /** `ctx.waitUntil` from the fetch handler: the nudge runs after the response is sent. */
  waitUntil?: WaitUntil
  /** Consumer tick used with `waitUntil` when no queue is bound (one batch per nudge). */
  run?: () => Promise<void>
  /** Logged, never thrown; defaults to `console.error`. */
  log?: (message: string, error: unknown) => void
}

/**
 * `Enqueue` port (`04-olaylar-isler-outbox`): a nudge, not the job itself. Correctness lives in the
 * outbox table, so delivery is **at-least-once**: Queues may redeliver a message, and `waitUntil` may
 * run the consumer twice if two requests nudge at once. The consumer claims rows conditionally, so a
 * duplicate nudge processes nothing extra. Losing a nudge is also safe against the outbox: the cron
 * sweep (or the self-host poller) picks the row up later.
 */
export function createEnqueue(opts: EnqueueOptions = {}): Enqueue {
  const log = opts.log ?? ((m, e) => console.error(m, e))

  return async (job) => {
    if (opts.queue) {
      try {
        await opts.queue.send(job)
        return
      } catch (error) {
        log("queue send failed; falling back to waitUntil", error)
      }
    }
    if (opts.waitUntil && opts.run) {
      const tick = opts.run().catch((error: unknown) => {
        log("background job tick failed", error)
      })
      opts.waitUntil(tick)
      return
    }
    // No queue and no consumer: nothing to wake. The job row waits for the next scheduled sweep.
  }
}
