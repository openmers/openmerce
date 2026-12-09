import {
  Alert,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  DataTableTable,
  DataTableToolbar,
  Heading,
  Input,
  Text,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { useCursorPages } from "../../lib/useCursorPages"

export const AUDIT_PAGE_SIZE = 20

type Row = {
  id: string
  createdAt: number
  actor: { type: string; id: number | null; name: string | null }
  action: string
  entityType: string | null
  entityPublicId: string | null
  channelId: number | null
}

const column = createDataTableColumnHelper<Row>()
const columns = [
  column.accessor("createdAt", {
    header: "When",
    cell: ({ row }) => formatDate(row.original.createdAt),
  }),
  column.display({
    id: "event",
    header: "Action",
    cell: ({ row }) => row.original.action,
  }),
  column.display({
    id: "actor",
    header: "Actor",
    cell: ({ row }) => row.original.actor.name ?? row.original.actor.type,
  }),
  column.accessor("entityType", {
    header: "Entity",
    cell: ({ row }) => {
      const { entityType, entityPublicId } = row.original
      if (!entityType) return "-"
      return entityPublicId ? `${entityType} · ${entityPublicId}` : entityType
    },
  }),
  column.accessor("channelId", {
    header: "Channel",
    cell: ({ row }) =>
      row.original.channelId === null ? "global" : String(row.original.channelId),
  }),
]

/** Settings → Audit log: read-only, newest first, scoped to the active channel. */
export function AuditPage() {
  const pages = useCursorPages(AUDIT_PAGE_SIZE)
  const [action, setAction] = useState("")
  const [entityType, setEntityType] = useState("")
  const query = useQuery({
    ...orpc.admin.audit.list.queryOptions({
      input: {
        cursor: pages.cursor,
        limit: AUDIT_PAGE_SIZE,
        action: action.trim() || undefined,
        entityType: entityType.trim() || undefined,
      },
    }),
    placeholderData: keepPreviousData,
  })
  const instance = useDataTable({
    data: query.data?.items ?? [],
    columns,
    getRowId: (row) => row.id,
    isLoading: query.isPending,
    pagination: pages.pagination(query.data?.nextCursor),
    hasNextPage: Boolean(query.data?.nextCursor),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="gap-2">
        <Heading level="h2">Audit log</Heading>
        <Input
          type="search"
          size="small"
          value={action}
          placeholder="Filter by action"
          aria-label="Filter by action"
          className="ml-auto w-56"
          onChange={(event) => {
            setAction(event.currentTarget.value)
            pages.reset()
          }}
        />
        <Input
          type="search"
          size="small"
          value={entityType}
          placeholder="Filter by entity type"
          aria-label="Filter by entity type"
          className="w-56"
          onChange={(event) => {
            setEntityType(event.currentTarget.value)
            pages.reset()
          }}
        />
      </DataTableToolbar>
      {query.error ? (
        <Alert variant="error" className="m-6">
          {toApiError(query.error).message}
        </Alert>
      ) : (
        <DataTableTable
          emptyState={{
            empty: { heading: "No audit rows", description: "Admin actions appear here." },
          }}
        />
      )}
      <DataTablePagination />
      <Text size="xsmall" className="px-4 pb-3 text-muted-foreground">
        Before/after payloads are not shown; they may contain customer data.
      </Text>
    </DataTable>
  )
}
