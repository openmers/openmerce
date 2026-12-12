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

/** New vs returning customers in the selected range: customers, orders and revenue, per currency. */
export function NewReturningSection({ range }: { range: { from: string; to: string } }) {
  const query = useQuery(rpc.admin.reports.newReturning.queryOptions({ input: range }))

  return (
    <Container className="flex flex-col gap-3">
      <Heading level="h2">New vs returning customers</Heading>
      {query.error ? (
        <Alert variant="error">{toApiError(query.error).message}</Alert>
      ) : !query.data ? (
        <Skeleton className="h-32 w-full" />
      ) : query.data.currencies.length === 0 ? (
        <Text size="small" className="text-muted-foreground">
          No customer orders in this period.
        </Text>
      ) : (
        query.data.currencies.map((row) => (
          <div key={row.currency} className="flex flex-col gap-2">
            <Text weight="plus">{row.currency}</Text>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHeaderCell>Group</TableHeaderCell>
                    <TableHeaderCell className="text-right">Customers</TableHeaderCell>
                    <TableHeaderCell className="text-right">Orders</TableHeaderCell>
                    <TableHeaderCell className="text-right">Revenue</TableHeaderCell>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[
                    ["New", row.newCustomers, row.newOrders, row.newTotal] as const,
                    [
                      "Returning",
                      row.returningCustomers,
                      row.returningOrders,
                      row.returningTotal,
                    ] as const,
                  ].map(([label, customers, orders, total]) => (
                    <TableRow key={label}>
                      <TableCell>{label}</TableCell>
                      <TableCell className="text-right tabular-nums">{customers}</TableCell>
                      <TableCell className="text-right tabular-nums">{orders}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        <Money amount={total} currency={row.currency} />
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
