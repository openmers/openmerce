import { logError } from "../features/observability/log/logError"
import { defineHandlers } from "./registry"
import type { JobHandler } from "./types"

// Domain events written for later subscribers; without a handler they would retry and end up dead.
const acknowledge: JobHandler = async () => {}

export const unconsumedEventHandlers = defineHandlers({
  "order.fulfilled": acknowledge,
  "order.completed": acknowledge,
  "return.requested": acknowledge,
  "payment.duplicate": acknowledge,
  "promotion.changed": acknowledge,
  "payment_method.changed": acknowledge,
  "shipping_method.changed": acknowledge,
  // Dead-letter alert: the ids are enough, the failed row keeps the error.
  "outbox.dead": async (job) => {
    const { outbox_id, topic } = job.payload as { outbox_id?: number; topic?: string }
    logError(`outbox row ${outbox_id} is dead (${topic})`)
  },
})
