import { Alert } from "@openmers/ui"

export function TestSendResult({
  status,
  error,
}: {
  status: "sent" | "skipped_no_provider" | "failed"
  error?: string
}) {
  if (status === "sent") return <Alert variant="success">Test e-mail sent to you.</Alert>
  if (status === "skipped_no_provider") {
    return <Alert variant="warning">No e-mail provider is configured, so nothing was sent.</Alert>
  }
  return <Alert variant="error">Test send failed{error ? `: ${error}` : "."}</Alert>
}
