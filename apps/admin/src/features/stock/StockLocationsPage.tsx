import {
  Alert,
  Button,
  Container,
  Heading,
  Input,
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
import { useNavigate } from "@tanstack/react-router"
import { type FormEvent, useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { CreateLocationDialog } from "./CreateLocationDialog"
import { LowStockThresholdForm } from "./LowStockThresholdForm"
import { StockImportButton } from "./StockImportButton"

/** Settings → Stock: warehouse list plus a lookup into a variant's stock screen. */
export function StockLocationsPage() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [creating, setCreating] = useState(false)
  const [variantId, setVariantId] = useState("")
  const query = useQuery(rpc.admin.stock.locations.list.queryOptions({ input: {} }))

  function openVariant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = variantId.trim()
    if (id === "") return
    void navigate({
      to: "/settings/stock/$variantPublicId",
      params: { variantPublicId: id },
    })
  }

  return (
    <Container className="flex flex-col gap-3 px-0">
      <div className="flex flex-wrap items-center gap-3 px-6">
        <Heading level="h2">Stock locations</Heading>
        {can("stock:write") ? (
          <Button type="button" size="small" onClick={() => setCreating(true)}>
            Create location
          </Button>
        ) : null}
        <StockImportButton />
        <form className="ml-auto flex items-end gap-2" onSubmit={openVariant}>
          <Input
            aria-label="Variant ID"
            placeholder="Variant ID"
            value={variantId}
            onChange={(event) => setVariantId(event.target.value)}
          />
          <Button type="submit" size="small" variant="secondary">
            Open variant stock
          </Button>
        </form>
      </div>
      {can("settings:read") ? (
        <div className="px-6">
          <LowStockThresholdForm />
        </div>
      ) : null}
      {query.error ? (
        <Alert variant="error" className="mx-6">
          {toApiError(query.error).message}
        </Alert>
      ) : !query.data ? (
        <Skeleton className="mx-6 h-24" />
      ) : query.data.length === 0 ? (
        <Text className="px-6 text-fg-muted">No locations yet.</Text>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Name</TableHeaderCell>
              <TableHeaderCell>City</TableHeaderCell>
              <TableHeaderCell>Country</TableHeaderCell>
              <TableHeaderCell>Pickup</TableHeaderCell>
              <TableHeaderCell>Active</TableHeaderCell>
              <TableHeaderCell>Priority</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {query.data.map((location) => (
              <TableRow key={location.publicId}>
                <TableCell>{location.name}</TableCell>
                <TableCell>{location.city ?? "-"}</TableCell>
                <TableCell>{location.countryCode ?? "-"}</TableCell>
                <TableCell>{location.pickupEnabled ? "Yes" : "No"}</TableCell>
                <TableCell>{location.active ? "Yes" : "No"}</TableCell>
                <TableCell>{location.channelPriority ?? "-"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {can("stock:write") ? (
        <CreateLocationDialog open={creating} onOpenChange={setCreating} />
      ) : null}
    </Container>
  )
}
