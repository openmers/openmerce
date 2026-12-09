import {
  Alert,
  Button,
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
import { useState } from "react"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"
import { CreatePriceListDialog } from "./CreatePriceListDialog"
import { DeletePriceListDialog } from "./DeletePriceListDialog"
import { EditPriceListDialog } from "./EditPriceListDialog"
import { NoPriceVariantsSection } from "./NoPriceVariantsSection"
import type { PriceList } from "./priceForm"

function windowLabel(startsAt: number | null, endsAt: number | null): string {
  if (startsAt === null && endsAt === null) return "Always"
  return `${startsAt === null ? "—" : formatDate(startsAt)} – ${endsAt === null ? "—" : formatDate(endsAt)}`
}

/** Settings → Price lists: each list plus create, edit and delete for `prices:write`. */
export function PriceListsPage() {
  const { can } = usePermissions()
  const canWrite = can("prices:write")
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<PriceList | null>(null)
  const [deleting, setDeleting] = useState<PriceList | null>(null)
  const query = useQuery(orpc.admin.priceLists.list.queryOptions({ input: {} }))

  return (
    <Container className="flex flex-col gap-3 px-0">
      <div className="flex flex-wrap items-center gap-3 px-6">
        <Heading level="h2">Price lists</Heading>
        {canWrite ? (
          <Button type="button" size="small" onClick={() => setCreating(true)}>
            Create price list
          </Button>
        ) : null}
      </div>
      {query.error ? (
        <Alert variant="error" className="mx-6">
          {toApiError(query.error).message}
        </Alert>
      ) : !query.data ? (
        <Skeleton className="mx-6 h-24" />
      ) : query.data.length === 0 ? (
        <Text className="px-6 text-fg-muted">No price lists yet.</Text>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>Name</TableHeaderCell>
              <TableHeaderCell>Type</TableHeaderCell>
              <TableHeaderCell>Currency</TableHeaderCell>
              <TableHeaderCell>Priority</TableHeaderCell>
              <TableHeaderCell>Includes tax</TableHeaderCell>
              <TableHeaderCell>Window</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              {canWrite ? <TableHeaderCell>Actions</TableHeaderCell> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {query.data.map((list) => (
              <TableRow key={list.publicId}>
                <TableCell>
                  <Link
                    to="/settings/prices/$priceListId"
                    params={{ priceListId: list.publicId }}
                    className="hover:underline"
                  >
                    {list.name}
                  </Link>
                </TableCell>
                <TableCell className="capitalize">{list.type}</TableCell>
                <TableCell>{list.currency}</TableCell>
                <TableCell className="tabular-nums">{list.priority}</TableCell>
                <TableCell>{list.includesTax ? "Yes" : "No"}</TableCell>
                <TableCell>{windowLabel(list.startsAt, list.endsAt)}</TableCell>
                <TableCell className="capitalize">{list.status}</TableCell>
                {canWrite ? (
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="small"
                        variant="secondary"
                        aria-label={`Edit ${list.name}`}
                        onClick={() => setEditing(list)}
                      >
                        Edit
                      </Button>
                      {list.type === "base" ? null : (
                        <Button
                          type="button"
                          size="small"
                          variant="danger"
                          aria-label={`Delete ${list.name}`}
                          onClick={() => setDeleting(list)}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <NoPriceVariantsSection
        priceListId={query.data?.find((list) => list.type === "base")?.publicId}
      />
      {canWrite ? (
        <>
          <CreatePriceListDialog open={creating} onOpenChange={setCreating} />
          {editing ? (
            <EditPriceListDialog
              key={editing.publicId}
              list={editing}
              onClose={() => setEditing(null)}
            />
          ) : null}
          {deleting ? (
            <DeletePriceListDialog
              key={deleting.publicId}
              list={deleting}
              onClose={() => setDeleting(null)}
            />
          ) : null}
        </>
      ) : null}
    </Container>
  )
}
