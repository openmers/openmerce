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
import { Link } from "@tanstack/react-router"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { AdjustStockForm } from "./AdjustStockForm"

/** Variant stock: levels per location plus a signed adjust form behind `stock:write`. */
export function VariantStockPage({ variantPublicId }: { variantPublicId: string }) {
  const { can } = usePermissions()
  const query = useQuery(orpc.admin.stock.levels.get.queryOptions({ input: { variantPublicId } }))

  return (
    <Container className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Link to="/settings/stock" className="txt-compact-small-plus hover:underline">
          ← Stock locations
        </Link>
        <Heading level="h2">Stock · {variantPublicId}</Heading>
      </div>
      {query.error ? (
        <Alert variant="error">{toApiError(query.error).message}</Alert>
      ) : !query.data ? (
        <Skeleton className="h-24" />
      ) : query.data.length === 0 ? (
        <Text className="text-fg-muted">No stock levels for this variant.</Text>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Location</TableHeaderCell>
              <TableHeaderCell>On hand</TableHeaderCell>
              <TableHeaderCell>Reserved</TableHeaderCell>
              <TableHeaderCell>Safety</TableHeaderCell>
              <TableHeaderCell>Available</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {query.data.map((level) => (
              <TableRow key={level.location}>
                <TableCell>{level.location}</TableCell>
                <TableCell className="tabular-nums">{level.onHand}</TableCell>
                <TableCell className="tabular-nums">{level.reserved}</TableCell>
                <TableCell className="tabular-nums">{level.safety}</TableCell>
                <TableCell className="tabular-nums">{level.available}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {can("stock:write") && query.data && query.data.length > 0 ? (
        <div className="flex flex-col gap-3">
          <Heading level="h3">Adjust stock</Heading>
          <AdjustStockForm variantPublicId={variantPublicId} levels={query.data} />
        </div>
      ) : null}
    </Container>
  )
}
