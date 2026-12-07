import {
  Alert,
  Button,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  DataTableTable,
  DataTableToolbar,
  Heading,
  StatusBadge,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { useCursorPages } from "../../lib/useCursorPages"
import { PaymentMethodChannelsCell } from "./PaymentCells"
import { handlerLabel } from "./paymentHandlers"
import type { PaymentMethodListItem } from "./paymentsForm"

export const PAYMENT_METHODS_PAGE_SIZE = 20

const column = createDataTableColumnHelper<PaymentMethodListItem>()
const columns = [
  column.accessor("name", { header: "Name" }),
  column.accessor("code", { header: "Code" }),
  column.accessor("handlerCode", {
    header: "Handler",
    cell: ({ row }) => handlerLabel(row.original.handlerCode),
  }),
  column.accessor("enabled", {
    header: "Enabled",
    cell: ({ row }) => (
      <StatusBadge color={row.original.enabled ? "green" : "grey"}>
        {row.original.enabled ? "Enabled" : "Disabled"}
      </StatusBadge>
    ),
  }),
  column.accessor("position", { header: "Position" }),
  column.display({
    id: "channels",
    header: "Channels",
    cell: ({ row }) => <PaymentMethodChannelsCell code={row.original.code} />,
  }),
]

export function PaymentMethodsPage() {
  const pages = useCursorPages(PAYMENT_METHODS_PAGE_SIZE)
  const navigate = useNavigate()
  const { can } = usePermissions()
  const query = useQuery({
    ...orpc.admin.paymentMethods.list.queryOptions({
      input: { cursor: pages.cursor, limit: PAYMENT_METHODS_PAGE_SIZE },
    }),
    placeholderData: keepPreviousData,
  })
  const instance = useDataTable({
    data: query.data?.items ?? [],
    columns,
    getRowId: (row) => row.code,
    isLoading: query.isPending,
    pagination: pages.pagination(query.data?.nextCursor),
    hasNextPage: Boolean(query.data?.nextCursor),
    onRowClick: (_event, row) =>
      void navigate({
        to: "/settings/payments/$paymentMethodCode",
        params: { paymentMethodCode: row.code },
      }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2">Payment methods</Heading>
        {can("settings:write") ? (
          <Button
            size="small"
            variant="secondary"
            className="ml-auto"
            onClick={() => navigate({ to: "/settings/payments/new" })}
          >
            New payment method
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
              heading: "No payment methods",
              description: "Methods for the active channel appear here.",
            },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
