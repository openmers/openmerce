import { formatLogLine, type LogFields } from "./format"

/**
 * The one place logging touches the console: format one structured line and write it to stderr.
 * Callers pass a plain message and optional error/fields; personal data and secrets are masked.
 */
export function logError(message: string, error?: unknown, fields?: LogFields): void {
  console.error(formatLogLine({ level: "error", message, error, fields }))
}
