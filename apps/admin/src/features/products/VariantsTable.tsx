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
import { usePermissions } from "../../lib/permissions"
import { ChangeUnitFactorDialog } from "./ChangeUnitFactorDialog"
import type { ProductDetail } from "./productForm"

/** Variant list; the only variant edit here is the unit factor change. */
export function VariantsTable({ variants }: { variants: ProductDetail["variants"] }) {
  const { can } = usePermissions()
  const canWrite = can("products:write")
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
            {canWrite ? <TableHeaderCell /> : null}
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
              {canWrite ? (
                <TableCell className="text-right">
                  <ChangeUnitFactorDialog variantId={variant.publicId} sku={variant.sku} />
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Container>
  )
}
