// One factory for both entry points (Node server and Worker) so the topic map cannot drift.

import { defineHandlers } from "../../../jobs/registry"
import type { JobHandler, JobHandlers } from "../../../jobs/types"
import {
  ADMIN_INVITE_EMAIL_EVENT,
  ADMIN_PASSWORD_RESET_EMAIL_EVENT,
  PASSWORD_RESET_EMAIL_EVENT,
} from "../../auth"
import { backInStockHandler } from "./backInStock"
import { cartReminderHandler } from "./cartReminder"
import { createDeliveryHandler, type DeliveryOptions } from "./delivery"
import { lowStockAdminHandler } from "./lowStockAdmin"
import { newOrderAdminHandler } from "./newOrderAdmin"
import { orderCancelledHandler } from "./orderCancelled"
import { orderDeliveredHandler } from "./orderDelivered"
import { NOTIFY_SEND_TOPIC, orderPlacedHandler } from "./orderPlaced"
import { orderShippedHandler } from "./orderShipped"
import { refundSettledHandler } from "./refundSettled"
import { returnApprovedHandler } from "./returnApproved"
import { returnRejectedHandler } from "./returnRejected"
import { reviewPendingAdminHandler } from "./reviewPendingAdmin"

/** Customer e-mail first, then the admin fan-out; both are idempotent on their deterministic ids. */
const orderPlacedFanout: JobHandler = async (job, ctx) => {
  await orderPlacedHandler(job, ctx)
  await newOrderAdminHandler(job, ctx)
}

/**
 * `order.placed`, `order.cancelled`, `fulfillment.shipped`, `fulfillment.delivered`,
 * `return.approved`, `return.rejected`, `refund.settled`, `cart.reminder` and `back_in_stock.available` fan out to delivery rows; `notify.send`,
 * `customer.password_reset` and `admin.invite`/`admin.password_reset` all go through the same
 * delivery handler. With no provider configured a notify row is logged `skipped_no_provider` and
 * succeeds (15-bildirimler §6).
 */
export function createNotifyHandlers(options: DeliveryOptions = {}): JobHandlers {
  const deliver = createDeliveryHandler(options)
  return defineHandlers({
    "order.placed": orderPlacedFanout,
    "order.cancelled": orderCancelledHandler,
    "fulfillment.shipped": orderShippedHandler,
    "fulfillment.delivered": orderDeliveredHandler,
    "return.approved": returnApprovedHandler,
    "return.rejected": returnRejectedHandler,
    "refund.settled": refundSettledHandler,
    "review.pending": reviewPendingAdminHandler,
    "stock.low": lowStockAdminHandler,
    "cart.reminder": cartReminderHandler,
    "back_in_stock.available": backInStockHandler,
    [NOTIFY_SEND_TOPIC]: deliver,
    [PASSWORD_RESET_EMAIL_EVENT]: deliver,
    [ADMIN_INVITE_EMAIL_EVENT]: deliver,
    [ADMIN_PASSWORD_RESET_EMAIL_EVENT]: deliver,
  })
}
