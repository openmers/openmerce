import {
  Container,
  Heading,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
} from "@openmers/ui"
import type { ProductDetail } from "./productForm"

/** Read-only variant list; variant editing is a later slice. */
export function VariantsTable({ variants }: { variants: ProductDetail["variants"] }) {
  return (
    <Container className="flex flex-col gap-3 px-0">
      <Heading level="h3" className="px-6">
        Variants
      </Heading>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHeaderCell>SKU</TableHeaderCell>
            <TableHeaderCell>Options</TableHeaderCell>
            <TableHeaderCell>Tax category</TableHeaderCell>
            <TableHeaderCell>Fulfillment</TableHeaderCell>
          </TableRow>
        </TableHeader>
        <TableBody>
          {variants.map((variant) => (
            <TableRow key={variant.publicId}>
              <TableCell>{variant.sku}</TableCell>
              <TableCell>
                {variant.optionValues.map((o) => `${o.option}: ${o.value}`).join(", ") || "-"}
              </TableCell>
              <TableCell>{variant.taxCategoryCode}</TableCell>
              <TableCell>{variant.fulfillmentType}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Container>
  )
}
