// One factory for both entry points (Node server and Worker) so the topic map cannot drift.

import { defineHandlers } from "../../../jobs/registry"
import type { JobHandlers } from "../../../jobs/types"
import { PASSWORD_RESET_EMAIL_EVENT } from "../../auth"
import { createDeliveryHandler, type DeliveryOptions } from "./delivery"
import { NOTIFY_SEND_TOPIC, orderPlacedHandler } from "./orderPlaced"

/**
 * `order.placed` fans out to delivery rows; `notify.send` and `customer.password_reset` both go
 * through the same delivery handler. With no provider configured a notify row is logged
 * `skipped_no_provider` and succeeds (15-bildirimler §6).
 */
export function createNotifyHandlers(options: DeliveryOptions = {}): JobHandlers {
  const deliver = createDeliveryHandler(options)
  return defineHandlers({
    "order.placed": orderPlacedHandler,
    [NOTIFY_SEND_TOPIC]: deliver,
    [PASSWORD_RESET_EMAIL_EVENT]: deliver,
  })
}
