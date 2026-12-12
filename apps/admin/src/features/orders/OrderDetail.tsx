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
import { formatDate, formatMoney } from "../../lib/format"
import { statusLabel } from "../../lib/statusLabel"
import { DocumentsSection } from "./DocumentsSection"
import { DownloadsSection } from "./DownloadsSection"
import { EditItemsPanel } from "./EditItemsPanel"
import { FulfillmentPanel } from "./FulfillmentPanel"
import { MethodMismatchAlert } from "./MethodMismatches"
import { NotesSection } from "./NotesSection"
import { OrderActions } from "./OrderActions"
import { OrderSteps } from "./OrderSteps"
import { ReturnsPanel } from "./ReturnsPanel"

/** Order view with its money actions (cancel, capture), notes, documents and fulfillment. */
export function OrderDetail({ id }: { id: string }) {
  const query = useQuery(rpc.admin.orders.get.queryOptions({ input: { id } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />

  const { order, paymentWarnings = [] } = query.data
  const money = (minor: number) => formatMoney(minor, order.currency)
  const totals: [string, number][] = [
    ["Subtotal", order.subtotalNet],
    ["Discount", -order.discountTotal],
    ["Shipping", order.shippingTotal],
    ["Tax", order.taxTotal],
    ["Total", order.totalGross],
  ]

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-center gap-3">
        <Heading level="h1">Order {order.number}</Heading>
        <Badge size="2xsmall">{statusLabel(order.state)}</Badge>
        <Badge size="2xsmall">{statusLabel(order.paymentStatus)}</Badge>
        <Badge size="2xsmall">{statusLabel(order.fulfillmentStatus)}</Badge>
        <Text size="small" className="text-muted-foreground">
          {formatDate(order.placedAt)}
        </Text>
        <OrderActions order={order} />
      </Container>
      {order.stockException ? (
        <Alert variant="warning">
          Stock was not reserved for this order. Checkout could not hold inventory, so nothing is
          being held; verify availability before completing or fulfilling it.
        </Alert>
      ) : null}
      <MethodMismatchAlert items={paymentWarnings} />
      <Container className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Item</TableHeaderCell>
              <TableHeaderCell>SKU</TableHeaderCell>
              <TableHeaderCell className="text-right">Qty</TableHeaderCell>
              <TableHeaderCell className="text-right">Unit price</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {order.lines.map((line) => (
              <TableRow key={line.id}>
                <TableCell>
                  {line.name}
                  {/* The seller needs these values to produce the item. */}
                  {Object.entries(line.personalization ?? {}).map(([key, value]) =>
                    line.images[key] ? (
                      <a key={key} href={line.images[key]} target="_blank" rel="noreferrer">
                        <img
                          src={line.images[key]}
                          alt={`${line.name} ${key}`}
                          className="mt-1 size-24 rounded-md border border-border object-cover"
                        />
                      </a>
                    ) : (
                      <Text key={key} size="small" className="text-muted-foreground">
                        {key}: {value === true ? "yes" : String(value)}
                      </Text>
                    ),
                  )}
                </TableCell>
                <TableCell>{line.sku ?? "-"}</TableCell>
                <TableCell className="text-right">{line.quantity}</TableCell>
                <TableCell className="text-right">{money(line.unitPriceGross)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Container>
      <Container className="flex flex-col gap-1">
        <Heading level="h3">Summary</Heading>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
          {totals.map(([label, amount]) => (
            <div key={label} className="contents">
              <dt>
                <Text size="small">{label}</Text>
              </dt>
              <dd className="text-right">
                <Text size="small" weight={label === "Total" ? "plus" : "regular"}>
                  {money(amount)}
                </Text>
              </dd>
            </div>
          ))}
        </dl>
      </Container>
      <EditItemsPanel order={order} />
      <DocumentsSection orderId={order.id} />
      <DownloadsSection orderId={order.id} />
      <NotesSection orderId={order.id} />
      <FulfillmentPanel orderId={order.id} lines={order.lines} />
      <ReturnsPanel orderId={order.id} lines={order.lines} currency={order.currency} />
      <OrderSteps orderId={order.id} />
    </div>
  )
}
