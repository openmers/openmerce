import {
  Alert,
  Button,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  DataTableTable,
  DataTableToolbar,
  Heading,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { useCursorPages } from "../../lib/useCursorPages"
import { ShippingMethodChannelsCell, ShippingZoneCell } from "./ShippingCells"
import { calculatorLabel } from "./shippingCalculators"
import type { ShippingMethodListItem } from "./shippingForm"

export const SHIPPING_METHODS_PAGE_SIZE = 20

const column = createDataTableColumnHelper<ShippingMethodListItem>()
const columns = [
  column.accessor("name", { header: "Name" }),
  column.accessor("calculatorCode", {
    header: "Calculator",
    cell: ({ row }) => calculatorLabel(row.original.calculatorCode),
  }),
  column.display({
    id: "zone",
    header: "Zone",
    cell: ({ row }) => <ShippingZoneCell zoneId={row.original.zoneId} />,
  }),
  column.display({
    id: "channels",
    header: "Channels",
    cell: ({ row }) => <ShippingMethodChannelsCell publicId={row.original.publicId} />,
  }),
]

export function ShippingMethodsPage() {
  const pages = useCursorPages(SHIPPING_METHODS_PAGE_SIZE)
  const navigate = useNavigate()
  const { can } = usePermissions()
  const query = useQuery({
    ...orpc.admin.shippingMethods.list.queryOptions({
      input: { cursor: pages.cursor, limit: SHIPPING_METHODS_PAGE_SIZE },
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
      void navigate({
        to: "/settings/shipping/$shippingMethodId",
        params: { shippingMethodId: row.publicId },
      }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2">Shipping methods</Heading>
        {can("settings:write") ? (
          <Button
            size="small"
            variant="secondary"
            className="ml-auto"
            onClick={() => navigate({ to: "/settings/shipping/new" })}
          >
            New shipping method
          </Button>
        ) : null}
      </DataTableToolbar>
      {query.error ? (
        <Alert variant="error" className="m-6">
          {toApiError(query.error).message}
        </Alert>
      ) : (
        <DataTableTable
          emptyState={{
            empty: {
              heading: "No shipping methods",
              description: "Methods for the active channel appear here.",
            },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
