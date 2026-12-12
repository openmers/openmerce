import {
  Alert,
  createDataTableColumnHelper,
  createDataTableCommandHelper,
  DataTable,
  DataTableCommandBar,
  DataTablePagination,
  type DataTableRowSelectionState,
  DataTableTable,
  DataTableToolbar,
  Heading,
  Input,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"
import { statusLabel } from "../../lib/statusLabel"
import { useCursorPages } from "../../lib/useCursorPages"
import { type BulkTagAction, CustomerBulkTagDialog } from "./CustomerBulkTagDialog"
import { CustomerFilters, type CustomerState } from "./CustomerFilters"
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
const command = createDataTableCommandHelper().command
const columns = [
  column.select(),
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
  column.accessor("state", {
    header: "Status",
    cell: ({ row }) => statusLabel(row.original.state),
  }),
  column.accessor("createdAt", {
    header: "Created",
    cell: ({ row }) => formatDate(row.original.createdAt),
  }),
]

export function CustomersPage() {
  const navigate = useNavigate()
  const pages = useCursorPages(PAGE_SIZE)
  const [q, setQ] = useState("")
  const [state, setState] = useState<CustomerState | undefined>()
  const [tag, setTag] = useState<string | undefined>()
  const [selection, setSelection] = useState<DataTableRowSelectionState>({})
  const [bulkAction, setBulkAction] = useState<BulkTagAction | null>(null)
  const canWrite = usePermissions().can("customers:write")
  const query = useQuery({
    ...rpc.admin.customers.list.queryOptions({
      input: { cursor: pages.cursor, limit: PAGE_SIZE, q: q.trim() || undefined, state, tag },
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
    rowSelection: canWrite
      ? { state: selection, onRowSelectionChange: setSelection, enableRowSelection: true }
      : undefined,
    commands: canWrite
      ? [
          command({ label: "Add tag", shortcut: "t", action: () => setBulkAction("add") }),
          command({ label: "Remove tag", shortcut: "u", action: () => setBulkAction("remove") }),
        ]
      : undefined,
    onRowClick: (_event, row) =>
      void navigate({ to: "/customers/$customerId", params: { customerId: row.id } }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2">Customers</Heading>
        <CustomerTagManager />
        <CustomerFilters
          state={state}
          tag={tag}
          onStateChange={(next) => {
            setState(next)
            pages.reset()
          }}
          onTagChange={(next) => {
            setTag(next)
            pages.reset()
          }}
        />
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
      <DataTableCommandBar selectedLabel={(count) => `${count} selected`} />
      <CustomerBulkTagDialog
        action={bulkAction}
        customerIds={Object.keys(selection)}
        onClose={() => setBulkAction(null)}
        onDone={() => setSelection({})}
      />
    </DataTable>
  )
}
