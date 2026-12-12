import {
  Alert,
  Container,
  Heading,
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
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

/** Paid revenue and order count per payment method in the selected range, per currency. */
export function PaymentMethodsSection({ range }: { range: { from: string; to: string } }) {
  const query = useQuery(rpc.admin.reports.paymentMethods.queryOptions({ input: range }))

  return (
    <Container className="flex flex-col gap-3">
      <Heading level="h2">Sales by payment method</Heading>
      {query.error ? (
        <Alert variant="error">{toApiError(query.error).message}</Alert>
      ) : !query.data ? (
        <Skeleton className="h-32 w-full" />
      ) : query.data.currencies.length === 0 ? (
        <Text size="small" className="text-muted-foreground">
          No paid payments in this period.
        </Text>
      ) : (
        query.data.currencies.map((row) => (
          <div key={row.currency} className="flex flex-col gap-2">
            <Text weight="plus">{row.currency}</Text>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHeaderCell>Payment method</TableHeaderCell>
                    <TableHeaderCell className="text-right">Orders</TableHeaderCell>
                    <TableHeaderCell className="text-right">Revenue</TableHeaderCell>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {row.items.map((item) => (
                    <TableRow key={item.methodCode}>
                      <TableCell>{item.methodName}</TableCell>
                      <TableCell className="text-right tabular-nums">{item.orderCount}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money amount={item.total} currency={row.currency} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        ))
      )}
    </Container>
  )
}
