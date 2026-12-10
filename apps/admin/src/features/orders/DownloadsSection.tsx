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
import { formatDate } from "../../lib/format"

type Entitlement = {
  publicId: string
  label: string
  downloads: number
  downloadLimit: number
  remaining: number
  expiresAt: number
  revokedAt: number | null
}

/** Digital download entitlements of one order; the card only appears when the order has any. */
export function DownloadsSection({ orderId }: { orderId: string }) {
  const query = useQuery(rpc.admin.orders.entitlements.list.queryOptions({ input: { orderId } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-24 w-full" />
  const items = query.data.items as Entitlement[]
  if (items.length === 0) return null

  return (
    <Container className="flex flex-col gap-2 px-0">
      <Heading level="h3">Downloads</Heading>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHeaderCell>File</TableHeaderCell>
            <TableHeaderCell className="text-right">Used</TableHeaderCell>
            <TableHeaderCell className="text-right">Remaining</TableHeaderCell>
            <TableHeaderCell>Expires</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.publicId}>
              <TableCell>{item.label}</TableCell>
              <TableCell className="text-right">
                {item.downloads} / {item.downloadLimit}
              </TableCell>
              <TableCell className="text-right">{item.remaining}</TableCell>
              <TableCell>
                <Text size="small">{formatDate(item.expiresAt)}</Text>
              </TableCell>
              <TableCell>
                <Badge size="2xsmall">
                  {item.revokedAt !== null
                    ? "revoked"
                    : item.expiresAt <= Date.now()
                      ? "expired"
                      : "active"}
                </Badge>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Container>
  )
}
