import {
  Alert,
  Badge,
  Container,
  Heading,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
} from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { statusLabel } from "../../lib/statusLabel"

type StepStatus = "pending" | "sending" | "sent" | "failed" | "dead"

const STATUS_COLOR: Record<StepStatus, "green" | "red" | "blue" | "orange" | "grey"> = {
  pending: "blue",
  sending: "orange",
  sent: "green",
  failed: "red",
  dead: "red",
}

// Outbox events that can name an order; anything else shows the raw topic.
const TOPIC_LABELS: Record<string, string> = {
  "order.created": "Order created",
  "order.placed": "Order placed",
  "order.fulfilled": "Order fulfilled",
  "order.completed": "Order completed",
  "invoice.issue": "Issue invoice",
  "notify.send": "Send notification",
  "fulfillment.shipped": "Fulfillment shipped",
  "fulfillment.delivered": "Fulfillment delivered",
  "payment.duplicate": "Duplicate payment",
  "refund.settled": "Refund settled",
  "return.requested": "Return requested",
  "return.approved": "Return approved",
  "return.rejected": "Return rejected",
  "return.refund_requested": "Return refund requested",
}

const topicLabel = (topic: string) =>
  (Object.hasOwn(TOPIC_LABELS, topic) && TOPIC_LABELS[topic]) || topic

/** Read-only outbox steps (invoice, label, notification) of one order; no payload bodies. */
export function OrderSteps({ orderId }: { orderId: string }) {
  const query = useQuery(rpc.admin.orders.steps.queryOptions({ input: { id: orderId } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-24 w-full" />

  const { items } = query.data
  return (
    <Container className="flex flex-col gap-3 px-0">
      <Heading level="h3">Steps</Heading>
      {items.length === 0 ? (
        <Text size="small" className="text-muted-foreground">
          No outbox steps for this order yet.
        </Text>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Topic</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell className="text-right">Attempts</TableHeaderCell>
              <TableHeaderCell>Last error</TableHeaderCell>
              <TableHeaderCell>Updated</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((step) => (
              <TableRow key={step.id}>
                <TableCell>{topicLabel(step.topic)}</TableCell>
                <TableCell>
                  <Badge size="2xsmall" color={STATUS_COLOR[step.status]}>
                    {statusLabel(step.status)}
                  </Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">{step.attempts}</TableCell>
                <TableCell>
                  <Text size="small" className="text-muted-foreground">
                    {step.lastError ?? "-"}
                  </Text>
                </TableCell>
                <TableCell>
                  <Text size="small" className="text-muted-foreground">
                    {formatDate(step.updatedAt)}
                  </Text>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Container>
  )
}
