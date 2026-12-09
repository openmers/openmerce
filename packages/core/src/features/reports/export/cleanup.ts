import type { JobHandler } from "../../../jobs/types"

/**
 * Delayed cleanup (05-ticaret/16-raporlama.md section 5): once the 24-hour link expires, the export
 * object is deleted. Deleting a missing object is a no-op, so a retried job is safe.
 */
export const runReportExportCleanup: JobHandler = async (job, ctx) => {
  const objectKey = job.payload.objectKey
  if (typeof objectKey !== "string" || !objectKey.startsWith("private/exports/")) return
  await ctx.platform.storage.delete(objectKey)
}
