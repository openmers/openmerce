import {
  Alert,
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
import { PromotionChannelsCell } from "./PromotionChannelsCell"
import type { PromotionListItem } from "./promotionsForm"

export const PROMOTIONS_PAGE_SIZE = 20

const ALL = "all"

const column = createDataTableColumnHelper<PromotionListItem>()
const columns = [
  column.accessor("name", { header: "Name" }),
  column.accessor("couponCode", {
    header: "Coupon code",
    cell: ({ row }) => row.original.couponCode ?? "—",
  }),
  column.accessor("enabled", {
    header: "Enabled",
    cell: ({ row }) => (
      <StatusBadge color={row.original.enabled ? "green" : "grey"}>
        {row.original.enabled ? "Enabled" : "Disabled"}
      </StatusBadge>
    ),
  }),
  column.accessor("startsAt", {
    header: "Starts",
    cell: ({ row }) => (row.original.startsAt ? formatDate(row.original.startsAt) : "—"),
  }),
  column.accessor("endsAt", {
    header: "Ends",
    cell: ({ row }) => (row.original.endsAt ? formatDate(row.original.endsAt) : "—"),
  }),
  column.accessor("used", {
    header: "Usage",
    cell: ({ row }) => `${row.original.used} / ${row.original.usageLimit ?? "∞"}`,
  }),
  column.display({
    id: "channels",
    header: "Channels",
    cell: ({ row }) => <PromotionChannelsCell publicId={row.original.publicId} />,
  }),
]

export function PromotionsPage() {
  const pages = useCursorPages(PROMOTIONS_PAGE_SIZE)
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [enabled, setEnabled] = useState<boolean | undefined>()
  const query = useQuery({
    ...rpc.admin.promotions.list.queryOptions({
      input: { cursor: pages.cursor, limit: PROMOTIONS_PAGE_SIZE, enabled },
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
      void navigate({ to: "/promotions/$promotionId", params: { promotionId: row.publicId } }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2">Promotions</Heading>
        <Select
          size="small"
          value={enabled === undefined ? ALL : String(enabled)}
          onValueChange={(value) => {
            setEnabled(value === ALL ? undefined : value === "true")
            pages.reset()
          }}
        >
          <SelectTrigger aria-label="Enabled filter" className="ml-auto w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All promotions</SelectItem>
            <SelectItem value="true">Enabled</SelectItem>
            <SelectItem value="false">Disabled</SelectItem>
          </SelectContent>
        </Select>
        {can("promotions:write") ? (
          <Button
            size="small"
            variant="secondary"
            onClick={() => navigate({ to: "/promotions/new" })}
          >
            New promotion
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
              heading: "No promotions",
              description: "Promotions for the active channel appear here.",
            },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
