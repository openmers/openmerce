import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Container,
  Skeleton,
  Text,
  Textarea,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { printHtml } from "../../lib/printHtml"
import { returnKindLabel, statusLabel } from "../../lib/statusLabel"
import { ManualRefundNotice } from "./ManualRefundNotice"
import { ReturnShipmentForm } from "./ReturnShipmentForm"

type Line = { id: string; name: string; quantity: number }
type ReturnRow = {
  id: string
  orderId: string
  state: "requested" | "approved" | "received" | "rejected"
  kind: "withdrawal" | "other"
  createdAt: number
}

/** One return: reason and lines from `get`, with the actions its state allows. */
export function ReturnItem({
  orderId,
  item,
  lines,
  currency,
  canWrite,
}: {
  orderId: string
  item: ReturnRow
  lines: Line[]
  currency: string
  canWrite: boolean
}) {
  const queryClient = useQueryClient()
  const detail = useQuery(rpc.admin.returns.get.queryOptions({ input: { id: item.id } }))
  const [restock, setRestock] = useState<Record<string, boolean>>({})
  const [rejectionReason, setRejectionReason] = useState("")
  const names = new Map(lines.map((line) => [line.id, line.name]))

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: rpc.admin.returns.list.key({ input: { orderId } }),
    })
    void queryClient.invalidateQueries({
      queryKey: rpc.admin.returns.get.key({ input: { id: item.id } }),
    })
  }

  const action = useMutation({
    mutationFn: async (kind: "approve" | "reject" | "receive") => {
      if (kind === "approve") return rpc.admin.returns.approve({ id: item.id })
      if (kind === "reject") {
        const reason = rejectionReason.trim()
        return rpc.admin.returns.reject({ id: item.id, ...(reason ? { reason } : {}) })
      }
      const restockLines = detail.data?.return.lines ?? []
      return rpc.admin.returns.receive({
        id: item.id,
        restock: restockLines.map((line) => ({
          orderLineId: line.orderLineId,
          restockable: restock[line.orderLineId] ?? line.restockable,
        })),
      })
    },
    onSuccess: () => {
      toast.success("Return updated")
      invalidate()
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  const print = useMutation({
    mutationFn: () => rpc.admin.documents.returnLabel({ returnId: item.id }),
    onSuccess: (document) => printHtml(document.html),
    onError: (error) => toast.error(toApiError(error).message),
  })

  return (
    <Container className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge size="2xsmall">{statusLabel(item.state)}</Badge>
        <Text size="small">{returnKindLabel(item.kind)}</Text>
        <Text size="small" className="text-muted-foreground">
          {formatDate(item.createdAt)}
        </Text>
        <Button
          type="button"
          size="small"
          variant="secondary"
          className="ml-auto"
          isLoading={print.isPending}
          onClick={() => print.mutate()}
        >
          Print label
        </Button>
      </div>

      {detail.error ? <Alert variant="error">{toApiError(detail.error).message}</Alert> : null}
      {!detail.data && !detail.error ? <Skeleton className="h-8 w-full" /> : null}
      {detail.data ? (
        <div className="flex flex-col gap-2">
          <Text size="small">Reason: {detail.data.return.reason ?? "-"}</Text>
          {item.state === "rejected" && detail.data.return.rejectionReason ? (
            <Text size="small" className="whitespace-pre-line">
              Rejection reason: {detail.data.return.rejectionReason}
            </Text>
          ) : null}
          <ul className="flex flex-col gap-1">
            {detail.data.return.lines.map((line) => (
              <li key={line.orderLineId} className="flex items-center gap-2">
                {canWrite && item.state === "approved" ? (
                  <Checkbox
                    aria-label={`Restock ${names.get(line.orderLineId) ?? "item"}`}
                    checked={restock[line.orderLineId] ?? line.restockable}
                    onCheckedChange={(checked) =>
                      setRestock((current) => ({ ...current, [line.orderLineId]: checked }))
                    }
                  />
                ) : null}
                <Text size="small">
                  {names.get(line.orderLineId) ?? "Unknown item"} × {line.quantity}
                </Text>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {detail.data ? (
        <div className="flex flex-col gap-2">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
            {(
              [
                ["Return code", detail.data.return.returnCode],
                [
                  "Shipment",
                  detail.data.return.shipmentStatus &&
                    statusLabel(detail.data.return.shipmentStatus),
                ],
                ["Carrier", detail.data.return.shipmentCarrier],
                ["Tracking", detail.data.return.trackingNumber],
              ] as [string, string | null][]
            ).map(([label, value]) => (
              <div key={label} className="contents">
                <dt>
                  <Text size="small" className="text-muted-foreground">
                    {label}
                  </Text>
                </dt>
                <dd>
                  <Text size="small">{value ?? "-"}</Text>
                </dd>
              </div>
            ))}
          </dl>
          {canWrite && item.state === "approved" ? (
            <ReturnShipmentForm data={detail.data.return} onSaved={invalidate} />
          ) : null}
        </div>
      ) : null}

      {canWrite && (item.state === "requested" || item.state === "approved") ? (
        <Textarea
          aria-label="Rejection reason"
          rows={2}
          maxLength={1000}
          placeholder="Rejection reason (optional, sent to the customer)"
          value={rejectionReason}
          onChange={(event) => setRejectionReason(event.target.value)}
        />
      ) : null}

      {canWrite && (item.state === "requested" || item.state === "approved") ? (
        <div className="flex gap-2">
          {item.state === "requested" ? (
            <Button
              type="button"
              size="small"
              isLoading={action.isPending}
              onClick={() => action.mutate("approve")}
            >
              Approve
            </Button>
          ) : null}
          {item.state === "approved" && detail.data ? (
            <Button
              type="button"
              size="small"
              isLoading={action.isPending}
              onClick={() => action.mutate("receive")}
            >
              Receive
            </Button>
          ) : null}
          <Button
            type="button"
            size="small"
            variant="danger"
            isLoading={action.isPending}
            onClick={() => action.mutate("reject")}
          >
            Reject
          </Button>
        </div>
      ) : null}

      {detail.data?.manualRefund ? (
        <ManualRefundNotice
          orderId={orderId}
          returnId={item.id}
          due={detail.data.manualRefund}
          currency={currency}
          canWrite={canWrite}
          onRecorded={invalidate}
        />
      ) : null}
    </Container>
  )
}
