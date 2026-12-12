import {
  Alert,
  Checkbox,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  DataTableTable,
  DataTableToolbar,
  Heading,
  Input,
  Label,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { useCursorPages } from "../../lib/useCursorPages"

const PAGE_SIZE = 20

type Row = {
  variantId: string
  sku: string
  productName: string
  onHand: number
  reserved: number
  available: number
}

const column = createDataTableColumnHelper<Row>()
const columns = [
  column.accessor("productName", { header: "Product" }),
  column.accessor("sku", { header: "SKU" }),
  column.accessor("onHand", { header: "On hand" }),
  column.accessor("reserved", { header: "Reserved" }),
  column.accessor("available", { header: "Available" }),
]

/** Channel stock per variant; a row opens the variant's per-warehouse stock. */
export function StockLevelsPage() {
  const navigate = useNavigate()
  const pages = useCursorPages(PAGE_SIZE)
  const [q, setQ] = useState("")
  const [lowOnly, setLowOnly] = useState(false)
  const query = useQuery({
    ...rpc.admin.stock.levels.list.queryOptions({
      input: {
        cursor: pages.cursor,
        limit: PAGE_SIZE,
        q: q.trim() || undefined,
        lowOnly: lowOnly || undefined,
      },
    }),
    placeholderData: keepPreviousData,
  })
  const instance = useDataTable({
    data: query.data?.items ?? [],
    columns,
    getRowId: (row) => row.variantId,
    isLoading: query.isPending,
    pagination: pages.pagination(query.data?.nextCursor),
    hasNextPage: Boolean(query.data?.nextCursor),
    onRowClick: (_event, row) =>
      navigate({
        to: "/settings/stock/$variantPublicId",
        params: { variantPublicId: row.variantId },
      }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2">Stock</Heading>
        <div className="ml-auto flex items-center gap-2">
          <Checkbox
            id="lowOnly"
            checked={lowOnly}
            onCheckedChange={(checked) => {
              setLowOnly(checked === true)
              pages.reset()
            }}
          />
          <Label htmlFor="lowOnly">Low stock only</Label>
        </div>
        <Input
          type="search"
          size="small"
          value={q}
          placeholder="Search SKU or product"
          aria-label="Search stock"
          className="w-64"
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
            empty: {
              heading: "No stock",
              description: "Variants with stock in this channel's warehouses appear here.",
            },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
