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
import type { PostTagListItem } from "./tagsForm"

export const TAGS_PAGE_SIZE = 100

const column = createDataTableColumnHelper<PostTagListItem>()
const columns = [
  column.accessor("name", { header: "Name", cell: ({ row }) => row.original.name || "—" }),
  column.accessor("slug", { header: "Slug" }),
]

/** All blog tags (global). */
export function PostTagsPage() {
  const tags = useCursorPages(TAGS_PAGE_SIZE)
  const navigate = useNavigate()
  const { can } = usePermissions()
  const query = useQuery({
    ...orpc.admin.postTags.list.queryOptions({
      input: { cursor: tags.cursor, limit: TAGS_PAGE_SIZE },
    }),
    placeholderData: keepPreviousData,
  })
  const instance = useDataTable({
    data: query.data?.items ?? [],
    columns,
    getRowId: (row) => row.publicId,
    isLoading: query.isPending,
    pagination: tags.pagination(query.data?.nextCursor),
    hasNextPage: Boolean(query.data?.nextCursor),
    onRowClick: (_event, row) =>
      void navigate({ to: "/blog/tags/$tagId", params: { tagId: row.publicId } }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2">Blog tags</Heading>
        {can("pages:write") ? (
          <Button
            size="small"
            variant="secondary"
            className="ml-auto"
            onClick={() => navigate({ to: "/blog/tags/new" })}
          >
            New tag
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
            empty: { heading: "No tags", description: "Create tags to group blog posts." },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
