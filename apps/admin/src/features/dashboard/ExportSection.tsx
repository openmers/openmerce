import {
  Alert,
  Button,
  Container,
  DatePicker,
  fromDateValue,
  Heading,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
  toast,
  toDateValue,
} from "@openmers/ui"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { api } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

const KINDS = [
  { value: "orders", label: "Orders" },
  { value: "order_lines", label: "Order lines" },
  { value: "customers", label: "Customers" },
  { value: "stock", label: "Stock" },
] as const

type Kind = (typeof KINDS)[number]["value"]
const RANGE_KINDS: ReadonlySet<Kind> = new Set(["orders", "order_lines"])

/** Queues a CSV export for the current channel; no file is produced in the request. */
export function ExportSection({ today }: { today: string }) {
  const [kind, setKind] = useState<Kind>("orders")
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const needsRange = RANGE_KINDS.has(kind)

  const start = useMutation({
    mutationFn: () => api.admin.reports.export(needsRange ? { kind, from, to } : { kind }),
    onSuccess: () => toast.success("Export queued"),
    onError: (error) => toast.error(toApiError(error).message),
  })

  return (
    <Container className="flex flex-col gap-3">
      <Heading level="h2">Export data</Heading>
      <Text size="small" className="text-muted-foreground">
        The download link will arrive by e-mail to your address.
      </Text>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <Text size="small" className="text-muted-foreground">
            Data
          </Text>
          <Select value={kind} onValueChange={(value) => setKind(value as Kind)}>
            <SelectTrigger aria-label="Export data" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {KINDS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {needsRange ? (
          <>
            <div className="flex flex-col gap-1">
              <Text size="small" className="text-muted-foreground">
                From
              </Text>
              <DatePicker
                aria-label="Export from day"
                value={toDateValue(from, "day")}
                onValueChange={(value) => {
                  const day = fromDateValue(value)?.slice(0, 10)
                  if (day) setFrom(day)
                }}
                size="small"
                className="w-44"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Text size="small" className="text-muted-foreground">
                To
              </Text>
              <DatePicker
                aria-label="Export to day"
                value={toDateValue(to, "day")}
                onValueChange={(value) => {
                  const day = fromDateValue(value)?.slice(0, 10)
                  if (day) setTo(day)
                }}
                size="small"
                className="w-44"
              />
            </div>
          </>
        ) : null}
        <Button
          type="button"
          size="small"
          isLoading={start.isPending}
          onClick={() => start.mutate()}
        >
          Export
        </Button>
      </div>
      {start.isError ? (
        <Alert variant="error">{toApiError(start.error).message}</Alert>
      ) : start.isSuccess ? (
        <Alert variant="success">Export queued. The download link will arrive by e-mail.</Alert>
      ) : null}
    </Container>
  )
}
