// Admin keeps a fixed en-US output for now; the implementation lives in @openmers/ui.
export { formatDate, formatMoney } from "@openmers/ui"

/** Human file size in binary steps: bytes below 1 KB, then KB, then MB. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
