import { defineHandlers } from "../../jobs/registry"
import type { JobHandlers } from "../../jobs/types"
import { applyOrderCancelled } from "./apply/applyOrderCancelled"
import { applyOrderPlaced } from "./apply/applyOrderPlaced"
import { applyRefundSettled } from "./apply/applyRefundSettled"
import { REPORT_REBUILD_EVENT, rebuildReportDays } from "./rebuild/rebuildEvent"

/**
 * Report summary consumers (05-ticaret/16-raporlama.md section 3). Each topic is independent of
 * notify; the entry points compose the two handler maps with `composeJobHandlers`, which runs all
 * handlers of a topic so one failing consumer does not starve the other on retry.
 */
export function createReportHandlers(): JobHandlers {
  return defineHandlers({
    "order.placed": applyOrderPlaced,
    "order.cancelled": applyOrderCancelled,
    "refund.settled": applyRefundSettled,
    [REPORT_REBUILD_EVENT]: rebuildReportDays,
  })
}
