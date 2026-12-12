import {
  Alert,
  Button,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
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
  Text,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { statusLabel } from "../../lib/statusLabel"
import { useCursorPages } from "../../lib/useCursorPages"
import { LegalPagesCard } from "./LegalPagesCard"
import type { PageListItem } from "./pagesForm"

export const PAGES_PAGE_SIZE = 100
const ALL = "all"
const STATUSES = ["draft", "published"] as const
type PageStatus = (typeof STATUSES)[number]

const column = createDataTableColumnHelper<PageListItem>()
const columns = [
  column.accessor("title", { header: "Title", cell: ({ row }) => row.original.title || "—" }),
  column.accessor("slug", { header: "Slug" }),
  column.accessor("status", {
    header: "Status",
    cell: ({ row }) => (
      <StatusBadge color={row.original.status === "published" ? "green" : "grey"}>
        {statusLabel(row.original.status)}
      </StatusBadge>
    ),
  }),
  column.accessor("channelIds", {
    header: "Channel",
    cell: ({ row }) => (
      <Text size="small" className="text-muted-foreground">
        {row.original.channelIds.join(", ") || "—"}
      </Text>
    ),
  }),
]

/** Content pages of the active channel, newest first. */
export function PagesPage() {
  const pages = useCursorPages(PAGES_PAGE_SIZE)
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [q, setQ] = useState("")
  const [status, setStatus] = useState<PageStatus | undefined>(undefined)
  const unfiltered = { cursor: pages.cursor, limit: PAGES_PAGE_SIZE }
  const query = useQuery({
    ...rpc.admin.pages.list.queryOptions({
      input: { ...unfiltered, q: q.trim() || undefined, status },
    }),
    placeholderData: keepPreviousData,
  })
  // Legal role selects need every published page, not the filtered rows; same key when unfiltered.
  const legal = useQuery({
    ...rpc.admin.pages.list.queryOptions({ input: unfiltered }),
    placeholderData: keepPreviousData,
  })
  const instance = useDataTable({
    data: query.data?.items ?? [],
    columns,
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
    onRowClick: (_event, row) =>
      void navigate({ to: "/pages/$pageId", params: { pageId: row.publicId } }),
  })

  return (
    <div className="flex flex-col gap-6">
      <LegalPagesCard pages={legal.data?.items ?? []} />
      <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
        <DataTableToolbar className="flex-wrap gap-2">
          <Heading level="h2" className="mr-auto">
            Pages
          </Heading>
          <DataTableSearch className="w-64 min-w-0 max-w-full" placeholder="Search title" />
          <Select
            size="small"
            value={status ?? ALL}
            onValueChange={(value) => {
              setStatus(value === ALL ? undefined : (value as PageStatus))
              pages.reset()
            }}
          >
            <SelectTrigger aria-label="Status filter" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All statuses</SelectItem>
              {STATUSES.map((value) => (
                <SelectItem key={value} value={value}>
                  {statusLabel(value)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {can("pages:write") ? (
            <Button size="small" variant="secondary" onClick={() => navigate({ to: "/pages/new" })}>
              New page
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
                heading: "No pages",
                description: "Content pages for the active channel appear here.",
              },
            }}
          />
        )}
        <DataTablePagination />
      </DataTable>
    </div>
  )
}
