import { defineHandlers } from "./registry"
import type { JobHandler, JobHandlers } from "./types"

/**
 * Merges handler groups for the entry points. The outbox registry holds one handler per topic;
 * when several groups register the same topic they all run for that job, in argument order.
 * Every handler of the topic runs even if an earlier one throws, and the first error is rethrown
 * afterwards so the outbox marks the row failed and retries the whole job. Consumers must be
 * idempotent (report rows use `stats_applied_events`, notify rows use deterministic ids), so the
 * successful ones safely run again on that retry.
 */
export function composeJobHandlers(...groups: readonly JobHandlers[]): JobHandlers {
  const byTopic = new Map<string, JobHandler[]>()
  for (const group of groups) {
    for (const [topic, handler] of Object.entries(group)) {
      const list = byTopic.get(topic)
      if (list) list.push(handler)
      else byTopic.set(topic, [handler])
    }
  }
  const merged: Record<string, JobHandler> = {}
  for (const [topic, handlers] of byTopic) {
    const [only] = handlers
    merged[topic] = handlers.length === 1 && only ? only : runAll(handlers)
  }
  return defineHandlers(merged)
}

function runAll(handlers: readonly JobHandler[]): JobHandler {
  return async (job, ctx) => {
    let failure: { error: unknown } | undefined
    for (const handler of handlers) {
      try {
        await handler(job, ctx)
      } catch (error) {
        failure ??= { error }
      }
    }
    if (failure) throw failure.error
  }
}
