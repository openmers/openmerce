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
  StatusBadge,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"
import { useCursorPages } from "../../lib/useCursorPages"
import { ProductBulkDelete } from "./ProductBulkDelete"
import { ProductExportButton } from "./ProductExportButton"
import { ProductImportButton } from "./ProductImportButton"
import { type ProductStatus, statusColor, statusLabel } from "./productForm"

export const PRODUCTS_PAGE_SIZE = 20

type Row = {
  publicId: string
  version: number
  name: string
  slug: string
  status: ProductStatus
  updatedAt: number
  hasUnpricedVariant?: boolean
}

const ALL = "all"

const column = createDataTableColumnHelper<Row>()
const columns = [
  column.accessor("name", { header: "Name" }),
  column.accessor("slug", { header: "Slug" }),
  column.accessor("status", {
    header: "Status",
    cell: ({ row }) => (
      <StatusBadge color={statusColor[row.original.status]}>
        {statusLabel[row.original.status]}
      </StatusBadge>
    ),
  }),
  column.accessor("updatedAt", {
    header: "Updated",
    cell: ({ row }) => formatDate(row.original.updatedAt),
  }),
  column.display({
    id: "price",
    header: "Price",
    cell: ({ row }) =>
      row.original.hasUnpricedVariant ? (
        <Badge color="orange" size="2xsmall">
          No price
        </Badge>
      ) : null,
  }),
]
const selectableColumns = [column.select(), ...columns]

export function ProductsPage() {
  const pages = useCursorPages(PRODUCTS_PAGE_SIZE)
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [status, setStatus] = useState<ProductStatus | undefined>()
  const [q, setQ] = useState("")
  const [selection, setSelection] = useState<DataTableRowSelectionState>({})
  const [bulkError, setBulkError] = useState<string | null>(null)
  const canDelete = can("products:delete")
  const query = useQuery({
    ...rpc.admin.products.list.queryOptions({
      input: { cursor: pages.cursor, limit: PRODUCTS_PAGE_SIZE, status, q: q.trim() || undefined },
    }),
    placeholderData: keepPreviousData,
  })
  const rows = query.data?.items ?? []
  const selected = rows
    .filter((row) => selection[row.publicId])
    .map(({ publicId, version }) => ({ publicId, version }))
  const instance = useDataTable({
    data: rows,
    columns: canDelete ? selectableColumns : columns,
    getRowId: (row) => row.publicId,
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
    rowSelection: canDelete
      ? { state: selection, onRowSelectionChange: setSelection, enableRowSelection: true }
      : undefined,
    onRowClick: (_event, row) =>
      void navigate({ to: "/products/$productId", params: { productId: row.publicId } }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2" className="mr-auto">
          Products
        </Heading>
        <DataTableSearch className="w-64 min-w-0 max-w-full" placeholder="Search name or SKU" />
        <Select
          size="small"
          value={status ?? ALL}
          onValueChange={(value) => {
            setStatus(value === ALL ? undefined : (value as ProductStatus))
            pages.reset()
          }}
        >
          <SelectTrigger aria-label="Status filter" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            {Object.entries(statusLabel).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <ProductExportButton />
        {canDelete ? (
          <ProductBulkDelete
            items={selected}
            onDone={() => setSelection({})}
            onError={setBulkError}
          />
        ) : null}
        {can("products:write") ? (
          <>
            <ProductImportButton />
            <Button
              size="small"
              variant="secondary"
              onClick={() => navigate({ to: "/products/new" })}
            >
              New product
            </Button>
          </>
        ) : null}
      </DataTableToolbar>
      {bulkError ? (
        <Alert variant="error" className="mx-6 mb-4">
          {bulkError}
        </Alert>
      ) : null}
      {query.error ? (
        <Alert variant="error" className="m-6">
          {toApiError(query.error).message}
        </Alert>
      ) : (
        <DataTableTable
          emptyState={{ empty: { heading: "No products", description: "Products appear here." } }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
