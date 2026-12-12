import {
  Alert,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  DataTableTable,
  DataTableToolbar,
  Heading,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate, formatMoney } from "../../lib/format"
import { useCursorPages } from "../../lib/useCursorPages"

const PAGE_SIZE = 20

type Row = {
  cartId: string
  email: string | null
  itemCount: number
  total: number
  currency: string
  updatedAt: number
  reminderSentAt: number | null
}

const column = createDataTableColumnHelper<Row>()
const columns = [
  column.accessor("updatedAt", {
    header: "Last activity",
    cell: ({ row }) => formatDate(row.original.updatedAt),
  }),
  column.accessor("email", {
    header: "E-mail",
    cell: ({ row }) => row.original.email ?? "Guest",
  }),
  column.accessor("itemCount", { header: "Items" }),
  column.accessor("total", {
    header: "Total",
    cell: ({ row }) => formatMoney(row.original.total, row.original.currency),
  }),
  column.accessor("reminderSentAt", {
    header: "Reminder",
    cell: ({ row }) =>
      row.original.reminderSentAt === null ? "Not sent" : formatDate(row.original.reminderSentAt),
  }),
]

/** Read-only list of the channel's abandoned carts (idle for the reminder delay). */
export function AbandonedCartsPage() {
  const pages = useCursorPages(PAGE_SIZE)
  const query = useQuery({
    ...rpc.admin.carts.abandonedList.queryOptions({
      input: { cursor: pages.cursor, limit: PAGE_SIZE },
    }),
    placeholderData: keepPreviousData,
  })
  const instance = useDataTable({
    data: query.data?.items ?? [],
    columns,
    getRowId: (row) => row.cartId,
    isLoading: query.isPending,
    pagination: pages.pagination(query.data?.nextCursor),
    hasNextPage: Boolean(query.data?.nextCursor),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="gap-2">
        <Heading level="h2">Abandoned carts</Heading>
      </DataTableToolbar>
      {query.error ? (
        <Alert variant="error" className="m-6">
          {toApiError(query.error).message}
        </Alert>
      ) : (
        <DataTableTable
          emptyState={{
            empty: {
              heading: "No abandoned carts",
              description: "Carts left idle past the reminder delay appear here.",
            },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
