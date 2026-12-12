import {
  Alert,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  DataTableTable,
  DataTableToolbar,
  Heading,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Link, useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { returnKindLabel, statusLabel } from "../../lib/statusLabel"
import { useCursorPages } from "../../lib/useCursorPages"

const PAGE_SIZE = 20
const ALL = "all"
const STATES = ["requested", "approved", "received", "rejected"] as const
type ReturnState = (typeof STATES)[number]

type Row = {
  id: string
  orderId: string
  orderNumber: string
  state: string
  kind: string
  createdAt: number
}

const column = createDataTableColumnHelper<Row>()
const columns = [
  column.accessor("createdAt", {
    header: "Created",
    cell: ({ row }) => formatDate(row.original.createdAt),
  }),
  column.accessor("orderNumber", {
    header: "Order",
    cell: ({ row }) => (
      <Link
        to="/orders/$orderId"
        params={{ orderId: row.original.orderId }}
        className="txt-compact-small-plus hover:underline"
        onClick={(event) => event.stopPropagation()}
      >
        {row.original.orderNumber}
      </Link>
    ),
  }),
  column.accessor("kind", {
    header: "Kind",
    cell: ({ row }) => returnKindLabel(row.original.kind),
  }),
  column.accessor("state", {
    header: "Status",
    cell: ({ row }) => statusLabel(row.original.state),
  }),
]

/** Channel-wide returns queue; a row opens its order, where the return is handled. */
export function ReturnsPage() {
  const navigate = useNavigate()
  const pages = useCursorPages(PAGE_SIZE)
  const [state, setState] = useState<ReturnState | undefined>()
  const query = useQuery({
    ...rpc.admin.returns.list.queryOptions({
      input: { cursor: pages.cursor, limit: PAGE_SIZE, state },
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
    onRowClick: (_event, row) =>
      navigate({ to: "/orders/$orderId", params: { orderId: row.orderId } }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="gap-2">
        <Heading level="h2">Returns</Heading>
        <Select
          size="small"
          value={state ?? ALL}
          onValueChange={(value) => {
            setState(value === ALL ? undefined : (value as ReturnState))
            pages.reset()
          }}
        >
          <SelectTrigger aria-label="Status filter" className="ml-auto w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            {STATES.map((value) => (
              <SelectItem key={value} value={value}>
                {statusLabel(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </DataTableToolbar>
      {query.error ? (
        <Alert variant="error" className="m-6">
          {toApiError(query.error).message}
        </Alert>
      ) : (
        <DataTableTable
          emptyState={{
            empty: { heading: "No returns", description: "Customer returns appear here." },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
