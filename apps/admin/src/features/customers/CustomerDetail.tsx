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
import { Link } from "@tanstack/react-router"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate, formatMoney } from "../../lib/format"

/** Read-only customer profile; editing, anonymization and groups UI are out of this slice. */
export function CustomerDetail({ id }: { id: string }) {
  const query = useQuery(orpc.admin.customers.get.queryOptions({ input: { id } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />

  const { customer } = query.data
  const name = [customer.firstName, customer.lastName].filter(Boolean).join(" ") || customer.email
  const money = (minor: number) => formatMoney(minor, customer.currency)
  const facts: [string, string][] = [
    ["Email", customer.email],
    ["Phone", customer.phone ?? "-"],
    ["Status", customer.state],
    ["Created", formatDate(customer.createdAt)],
    ["Groups", customer.groups.length > 0 ? customer.groups.join(", ") : "-"],
    ["Addresses", String(customer.addressCount)],
    ["Default addresses", String(customer.defaultAddressCount)],
    ["Orders", String(customer.orderCount)],
    ["Lifetime paid", money(customer.paidTotal)],
  ]

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-center gap-3">
        <Heading level="h1">{name}</Heading>
        <Badge size="2xsmall">{customer.state}</Badge>
      </Container>
      <Container className="flex flex-col gap-1">
        <Heading level="h3">Profile</Heading>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt>
                <Text size="small">{label}</Text>
              </dt>
              <dd className="text-right">
                <Text size="small">{value}</Text>
              </dd>
            </div>
          ))}
        </dl>
      </Container>
      <Container className="px-0">
        <Heading level="h3" className="mb-2">
          Last orders
        </Heading>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Order</TableHeaderCell>
              <TableHeaderCell>Placed</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell className="text-right">Total</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customer.lastOrders.map((order) => (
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
                <TableCell>{order.state}</TableCell>
                <TableCell className="text-right tabular-nums">{money(order.totalGross)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Container>
    </div>
  )
}
