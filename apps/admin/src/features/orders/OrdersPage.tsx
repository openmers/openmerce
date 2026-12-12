import {
  Alert,
  Badge,
  Button,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  type DataTableRowSelectionState,
  DataTableSearch,
  DataTableTable,
  DataTableToolbar,
  Heading,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate, formatMoney } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"
import { printHtml } from "../../lib/printHtml"
import { statusLabel } from "../../lib/statusLabel"
import { useCursorPages } from "../../lib/useCursorPages"
import { MethodMismatchesCard } from "./MethodMismatches"
import { type DayRange, OrderDateRange, rangeInput } from "./OrderDateRange"
import { PendingTransfersCard } from "./PendingTransfersCard"

const PAGE_SIZE = 20
const MAX_BATCH = 50
const ALL = "all"
const STATES = ["placed", "completed", "cancelled"] as const
type OrderState = (typeof STATES)[number]

type Row = {
  id: string
  number: string
  state: string
  paymentStatus: string
  currency: string
  totalGross: number
  stockException: boolean
  placedAt: number
}

const column = createDataTableColumnHelper<Row>()
const columns = [
  column.select(),
  column.accessor("number", { header: "Order" }),
  column.accessor("placedAt", {
    header: "Placed",
    cell: ({ row }) => formatDate(row.original.placedAt),
  }),
  column.accessor("state", {
    header: "Status",
    cell: ({ row }) => statusLabel(row.original.state),
  }),
  column.accessor("stockException", {
    header: "Stock",
    cell: ({ row }) =>
      row.original.stockException ? (
        <Badge size="2xsmall" color="red">
          Not reserved
        </Badge>
      ) : null,
  }),
  column.accessor("paymentStatus", {
    header: "Payment",
    cell: ({ row }) => statusLabel(row.original.paymentStatus),
  }),
  column.accessor("totalGross", {
    header: "Total",
    align: "right",
    headerAlign: "right",
    cell: ({ row }) => formatMoney(row.original.totalGross, row.original.currency),
  }),
]

export function OrdersPage() {
  const navigate = useNavigate()
  const pages = useCursorPages(PAGE_SIZE)
  const [selection, setSelection] = useState<DataTableRowSelectionState>({})
  const selectedIds = Object.keys(selection)
  const [q, setQ] = useState("")
  const [state, setState] = useState<OrderState | undefined>()
  const [range, setRange] = useState<DayRange>({})
  const { can } = usePermissions()
  const query = useQuery({
    ...rpc.admin.orders.list.queryOptions({
      input: {
        cursor: pages.cursor,
        limit: PAGE_SIZE,
        q: q.trim() || undefined,
        state,
        ...rangeInput(range),
      },
    }),
    placeholderData: keepPreviousData,
  })
  const printSlips = useMutation({
    mutationFn: (orderIds: string[]) => rpc.admin.documents.batch({ orderIds }),
    onSuccess: (document) => printHtml(document.html),
    onError: (error) => toast.error(toApiError(error).message),
  })
  const instance = useDataTable({
    data: query.data?.items ?? [],
    columns,
    getRowId: (row) => row.id,
    isLoading: query.isPending,
    pagination: pages.pagination(query.data?.nextCursor),
    hasNextPage: Boolean(query.data?.nextCursor),
    search: {
      state: q,
      onSearchChange: (next) => {
        setQ(next)
        pages.reset()
      },
    },
    rowSelection: {
      state: selection,
      onRowSelectionChange: setSelection,
      enableRowSelection: true,
    },
    onRowClick: (_event, row) => navigate({ to: "/orders/$orderId", params: { orderId: row.id } }),
  })
  const canPrint = selectedIds.length > 0 && selectedIds.length <= MAX_BATCH

  return (
    <div className="flex flex-col gap-6">
      <MethodMismatchesCard />
      <PendingTransfersCard />
      <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
        <DataTableToolbar className="gap-2">
          <Heading level="h2">Orders</Heading>
          <Select
            size="small"
            value={state ?? ALL}
            onValueChange={(value) => {
              setState(value === ALL ? undefined : (value as OrderState))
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
          <OrderDateRange
            value={range}
            onChange={(next) => {
              setRange(next)
              pages.reset()
            }}
          />
          <DataTableSearch
            className="w-64"
            placeholder={
              can("customers:read_pii") ? "Search order number or email" : "Search order number"
            }
          />
          <Button
            type="button"
            size="small"
            disabled={!canPrint || printSlips.isPending}
            onClick={() => printSlips.mutate(selectedIds)}
          >
            Print packing slips{selectedIds.length > 0 ? ` (${selectedIds.length})` : ""}
          </Button>
        </DataTableToolbar>
        {query.error ? (
          <Alert variant="error" className="m-6">
            {toApiError(query.error).message}
          </Alert>
        ) : (
          <DataTableTable
            emptyState={{ empty: { heading: "No orders", description: "Orders appear here." } }}
          />
        )}
        <DataTablePagination />
      </DataTable>
    </div>
  )
}
