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
  Text,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { useCursorPages } from "../../lib/useCursorPages"
import { LegalPagesCard } from "./LegalPagesCard"
import type { PageListItem } from "./pagesForm"

export const PAGES_PAGE_SIZE = 100

const column = createDataTableColumnHelper<PageListItem>()
const columns = [
  column.accessor("title", { header: "Title", cell: ({ row }) => row.original.title || "—" }),
  column.accessor("slug", { header: "Slug" }),
  column.accessor("status", {
    header: "Status",
    cell: ({ row }) => (
      <StatusBadge color={row.original.status === "published" ? "green" : "grey"}>
        {row.original.status === "published" ? "Published" : "Draft"}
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
  const query = useQuery({
    ...rpc.admin.pages.list.queryOptions({
      input: { cursor: pages.cursor, limit: PAGES_PAGE_SIZE },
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
      void navigate({ to: "/pages/$pageId", params: { pageId: row.publicId } }),
  })

  return (
    <div className="flex flex-col gap-6">
      <LegalPagesCard pages={query.data?.items ?? []} />
      <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
        <DataTableToolbar className="flex-wrap gap-2">
          <Heading level="h2">Pages</Heading>
          {can("pages:write") ? (
            <Button
              size="small"
              variant="secondary"
              className="ml-auto"
              onClick={() => navigate({ to: "/pages/new" })}
            >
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
