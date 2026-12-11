import {
  Alert,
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

/** Default threshold and cap match the report contract's low-stock defaults. */
const LOW_STOCK_THRESHOLD = 5
const LOW_STOCK_LIMIT = 50

/** Channel variants whose available stock is at or below the low-stock threshold, lowest first. */
export function LowStockSection() {
  const query = useQuery(
    rpc.admin.reports.lowStock.queryOptions({
      input: { threshold: LOW_STOCK_THRESHOLD, limit: LOW_STOCK_LIMIT },
    }),
  )

  return (
    <Container className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Heading level="h2">Low stock</Heading>
        <Text size="small" className="text-muted-foreground">
          Variants with {LOW_STOCK_THRESHOLD} or fewer available in this channel.
        </Text>
      </div>
      {query.error ? (
        <Alert variant="error">{toApiError(query.error).message}</Alert>
      ) : !query.data ? (
        <Skeleton className="h-32 w-full" />
      ) : query.data.items.length === 0 ? (
        <Text size="small" className="text-muted-foreground">
          No low-stock variants.
        </Text>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHeaderCell>Product</TableHeaderCell>
                <TableHeaderCell>SKU</TableHeaderCell>
                <TableHeaderCell className="text-right">Available</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.data.items.map((item) => (
                <TableRow key={item.variantPublicId}>
                  <TableCell>
                    <span className="block max-w-xs truncate">{item.productName}</span>
                    {item.variantName ? (
                      <Text size="small" className="text-muted-foreground">
                        {item.variantName}
                      </Text>
                    ) : null}
                  </TableCell>
                  <TableCell>{item.sku ?? "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{item.available}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Container>
  )
}
