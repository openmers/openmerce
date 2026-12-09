import { defineHandlers } from "../../jobs/registry"
import type { JobHandlers } from "../../jobs/types"
import { applyOrderCancelled } from "./apply/applyOrderCancelled"
import { applyOrderPlaced } from "./apply/applyOrderPlaced"
import { applyRefundSettled } from "./apply/applyRefundSettled"
import { runReportExportCleanup } from "./export/cleanup"
import { REPORT_EXPORT_CLEANUP_EVENT, REPORT_EXPORT_EVENT } from "./export/events"
import { runReportExport } from "./export/runExport"
import { REPORT_REBUILD_EVENT, rebuildReportDays } from "./rebuild/rebuildEvent"

/**
 * Report consumers (05-ticaret/16-raporlama.md sections 3 and 5). Summary topics stay independent of
 * notify; the CSV export uses the `export_ready` notify type. The entry points compose the two
 * handler maps with `composeJobHandlers`, which runs all handlers of a topic so one failing consumer
 * does not starve the other on retry.
 */
export function createReportHandlers(): JobHandlers {
  return defineHandlers({
    "order.placed": applyOrderPlaced,
    "order.cancelled": applyOrderCancelled,
    "refund.settled": applyRefundSettled,
    [REPORT_REBUILD_EVENT]: rebuildReportDays,
    [REPORT_EXPORT_EVENT]: runReportExport,
    [REPORT_EXPORT_CLEANUP_EVENT]: runReportExportCleanup,
  })
}
