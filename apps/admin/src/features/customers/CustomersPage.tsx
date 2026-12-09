import {
  Alert,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  DataTableTable,
  DataTableToolbar,
  Heading,
  Input,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { useCursorPages } from "../../lib/useCursorPages"
import { CustomerTagManager } from "./CustomerTagManager"

const PAGE_SIZE = 20

type Row = {
  id: string
  email: string
  firstName: string | null
  lastName: string | null
  phone: string | null
  state: string
  createdAt: number
}

const column = createDataTableColumnHelper<Row>()
const columns = [
  column.accessor("email", { header: "Customer" }),
  column.accessor("firstName", {
    header: "Name",
    cell: ({ row }) =>
      [row.original.firstName, row.original.lastName].filter(Boolean).join(" ") || "-",
  }),
  column.accessor("phone", {
    header: "Phone",
    cell: ({ row }) => row.original.phone ?? "-",
  }),
  column.accessor("state", { header: "Status" }),
  column.accessor("createdAt", {
    header: "Created",
    cell: ({ row }) => formatDate(row.original.createdAt),
  }),
]

export function CustomersPage() {
  const navigate = useNavigate()
  const pages = useCursorPages(PAGE_SIZE)
  const [q, setQ] = useState("")
  const query = useQuery({
    ...orpc.admin.customers.list.queryOptions({
      input: { cursor: pages.cursor, limit: PAGE_SIZE, q: q.trim() || undefined },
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
      void navigate({ to: "/customers/$customerId", params: { customerId: row.id } }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="gap-2">
        <Heading level="h2">Customers</Heading>
        <CustomerTagManager />
        <Input
          type="search"
          size="small"
          value={q}
          placeholder="Search email, name or phone"
          aria-label="Search customers"
          className="ml-auto w-64"
          onChange={(event) => {
            setQ(event.currentTarget.value)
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
            empty: { heading: "No customers", description: "Customers appear here." },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
