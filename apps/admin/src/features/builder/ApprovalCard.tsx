import { Badge, Button, Text } from "@openmers/ui"
import { Check, X } from "@openmers/ui/icons"

type Risk = "read" | "write" | "destructive" | "money" | "external"

/** The parts of a pending tool call the card needs; matches the `sessions.get` view. */
export type ApprovalCall = {
  callId: string
  name: string
  input: string
  status: string
  risk?: Risk
  parsedInput?: Record<string, unknown> | null
}

const riskColor = { destructive: "red", money: "orange", external: "purple" } as const

const REFERENCE_KEYS = new Set(["id", "orderId", "publicId", "paymentId"])

function parseInput(call: ApprovalCall): Record<string, unknown> {
  if (call.parsedInput) return call.parsedInput
  try {
    const value = JSON.parse(call.input) as unknown
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function label(key: string): string {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (s) => s.toUpperCase())
    .trim()
}

function fieldValue(value: unknown): string {
  if (value === null || value === undefined) return "—"
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  return JSON.stringify(value)
}

/** Card for a destructive/money/external call parked until the user decides. */
export function ApprovalCard({
  call,
  busy,
  onApprove,
  onReject,
}: {
  call: ApprovalCall
  busy?: boolean
  onApprove: (callId: string) => void
  onReject: (callId: string) => void
}) {
  const input = parseInput(call)
  const risk = call.risk ?? "destructive"
  const amount = input.amount
  const currency = typeof input.currency === "string" ? input.currency : null
  const referenceKey = [...REFERENCE_KEYS].find((key) => input[key] !== undefined)
  const rest = Object.entries(input).filter(
    ([key]) => key !== "amount" && key !== "currency" && key !== referenceKey,
  )

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-3">
      <div className="flex items-center gap-2">
        <Text size="small" weight="plus" family="mono">
          {call.name}
        </Text>
        <Badge size="2xsmall" color={riskColor[risk as keyof typeof riskColor] ?? "red"}>
          {risk}
        </Badge>
      </div>
      <div className="flex flex-col gap-1">
        {amount !== undefined && (
          <div className="flex items-baseline gap-2">
            <Text size="small" className="text-muted-foreground">
              Amount
            </Text>
            <Text size="small" weight="plus">
              {currency ? `${fieldValue(amount)} ${currency}` : fieldValue(amount)}
            </Text>
          </div>
        )}
        {referenceKey && (
          <div className="flex items-baseline gap-2">
            <Text size="small" className="text-muted-foreground">
              {label(referenceKey)}
            </Text>
            <Text size="small" weight="plus" family="mono">
              {fieldValue(input[referenceKey])}
            </Text>
          </div>
        )}
        {rest.map(([key, value]) => (
          <div key={key} className="flex items-baseline gap-2">
            <Text size="small" className="text-muted-foreground">
              {label(key)}
            </Text>
            <Text size="small" family="mono">
              {fieldValue(value)}
            </Text>
          </div>
        ))}
      </div>
      <Text size="small" className="text-muted-foreground">
        This cannot be undone.
      </Text>
      {/* shortcut: no bulk preview ("47 products will change") or 2FA re-prompt above a money threshold yet. */}
      <div className="flex gap-2">
        <Button
          type="button"
          size="small"
          variant="danger"
          disabled={busy}
          onClick={() => onApprove(call.callId)}
        >
          <Check aria-hidden size={14} />
          Approve
        </Button>
        <Button
          type="button"
          size="small"
          variant="secondary"
          disabled={busy}
          onClick={() => onReject(call.callId)}
        >
          <X aria-hidden size={14} />
          Reject
        </Button>
      </div>
    </div>
  )
}
