import {
  Alert,
  Money,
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
import { Link } from "@tanstack/react-router"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"

/** The five newest orders from the indexed order table, each linked to its detail screen. */
export function RecentOrders() {
  const query = useQuery(orpc.admin.orders.list.queryOptions({ input: { limit: 5 } }))

  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-32 w-full" />
  if (query.data.items.length === 0) {
    return (
      <Text size="small" className="text-muted-foreground">
        No orders yet.
      </Text>
    )
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHeaderCell>Order</TableHeaderCell>
            <TableHeaderCell>Placed</TableHeaderCell>
            <TableHeaderCell className="text-right">Total</TableHeaderCell>
          </TableRow>
        </TableHeader>
        <TableBody>
          {query.data.items.map((order) => (
            <TableRow key={order.id}>
              <TableCell>
                <Link
                  to="/orders/$orderId"
                  params={{ orderId: order.id }}
                  className="txt-compact-small-plus hover:underline"
                >
                  {order.number}
                </Link>
              </TableCell>
              <TableCell>{formatDate(order.placedAt)}</TableCell>
              <TableCell className="text-right tabular-nums">
                <Money amount={order.totalGross} currency={order.currency} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
