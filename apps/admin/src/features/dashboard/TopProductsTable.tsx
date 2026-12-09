import {
  Money,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
} from "@openmers/ui"

type Item = {
  variantPublicId: string | null
  productName: string
  variantName: string
  sku: string | null
  quantity: number
  netAmount: number
}

/** Top-selling variants for one currency, capped by the API at ten rows. */
export function TopProductsTable({ currency, items }: { currency: string; items: Item[] }) {
  if (items.length === 0) {
    return (
      <Text size="small" className="text-muted-foreground">
        No product sales in this period.
      </Text>
    )
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHeaderCell>Product</TableHeaderCell>
            <TableHeaderCell>SKU</TableHeaderCell>
            <TableHeaderCell className="text-right">Qty</TableHeaderCell>
            <TableHeaderCell className="text-right">Net</TableHeaderCell>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow
              key={`${item.variantPublicId ?? item.sku ?? item.productName}-${item.variantName}`}
            >
              <TableCell>
                <span className="block max-w-xs truncate">{item.productName}</span>
                <Text size="small" className="text-muted-foreground">
                  {item.variantName}
                </Text>
              </TableCell>
              <TableCell>{item.sku ?? "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{item.quantity}</TableCell>
              <TableCell className="text-right tabular-nums">
                <Money amount={item.netAmount} currency={currency} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
