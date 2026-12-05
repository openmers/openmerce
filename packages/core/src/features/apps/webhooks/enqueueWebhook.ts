import type { SQL } from "drizzle-orm"
import type { AtomicStatement, Platform } from "../../../platform"
import { enqueueStatement } from "../../outbox"
import { subscriptionIndex } from "./subscriptionIndex"

export type EnqueueWebhookInput = {
  /** Domain event name, e.g. `order.placed`; also the outbox `event` column. */
  topic: string
  payload: Record<string, unknown>
  now: number
  /** Bound to the command's success condition (e.g. "my order row won"). */
  when?: SQL
  requestId?: string
}

/**
 * One `webhook` outbox row per subscribed installation, returned as statements for the caller's `atomic()`.
 * No subscriber = no row (04-genisletme/03 §7); the caller never delivers inside the request.
 */
export async function enqueueWebhookStatements(
  p: Pick<Platform, "db">,
  input: EnqueueWebhookInput,
): Promise<AtomicStatement[]> {
  const subscriptions = await subscriptionIndex(p, input.topic)
  return subscriptions.map((subscription) =>
    enqueueStatement(
      p.db,
      {
        kind: "webhook",
        event: input.topic,
        payload: input.payload,
        appInstallationId: subscription.installationId,
        requestId: input.requestId,
      },
      input.now,
      input.when,
    ),
  )
}
