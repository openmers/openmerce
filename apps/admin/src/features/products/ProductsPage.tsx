import {
  Alert,
  Badge,
  Button,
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
import { ProductExportButton } from "./ProductExportButton"
import { ProductImportButton } from "./ProductImportButton"
import { type ProductStatus, statusColor, statusLabel } from "./productForm"

export const PRODUCTS_PAGE_SIZE = 20

type Row = {
  publicId: string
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

export function ProductsPage() {
  const pages = useCursorPages(PRODUCTS_PAGE_SIZE)
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [status, setStatus] = useState<ProductStatus | undefined>()
  const query = useQuery({
    ...rpc.admin.products.list.queryOptions({
      input: { cursor: pages.cursor, limit: PRODUCTS_PAGE_SIZE, status },
    }),
    placeholderData: keepPreviousData,
  })
  const instance = useDataTable({
    data: query.data?.items ?? [],
    columns,
    getRowId: (row) => row.publicId,
    isLoading: query.isPending,
    pagination: pages.pagination(query.data?.nextCursor),
    hasNextPage: Boolean(query.data?.nextCursor),
    onRowClick: (_event, row) =>
      void navigate({ to: "/products/$productId", params: { productId: row.publicId } }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="gap-2">
        <Heading level="h2">Products</Heading>
        <Select
          size="small"
          value={status ?? ALL}
          onValueChange={(value) => {
            setStatus(value === ALL ? undefined : (value as ProductStatus))
            pages.reset()
          }}
        >
          <SelectTrigger aria-label="Status filter" className="ml-auto w-36">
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
