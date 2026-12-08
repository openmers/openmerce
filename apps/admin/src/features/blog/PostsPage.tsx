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
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { useCursorPages } from "../../lib/useCursorPages"
import type { PostListItem } from "./postsForm"

export const POSTS_PAGE_SIZE = 100

const column = createDataTableColumnHelper<PostListItem>()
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
  column.accessor("publishedAt", {
    header: "Published",
    cell: ({ row }) => (
      <Text size="small" className="text-muted-foreground">
        {row.original.publishedAt
          ? new Date(row.original.publishedAt).toISOString().slice(0, 10)
          : "—"}
      </Text>
    ),
  }),
]

/** Blog posts of the active channel, newest published first. */
export function PostsPage() {
  const posts = useCursorPages(POSTS_PAGE_SIZE)
  const navigate = useNavigate()
  const { can } = usePermissions()
  const query = useQuery({
    ...orpc.admin.posts.list.queryOptions({
      input: { cursor: posts.cursor, limit: POSTS_PAGE_SIZE },
    }),
    placeholderData: keepPreviousData,
  })
  const instance = useDataTable({
    data: query.data?.items ?? [],
    columns,
    getRowId: (row) => row.publicId,
    isLoading: query.isPending,
    pagination: posts.pagination(query.data?.nextCursor),
    hasNextPage: Boolean(query.data?.nextCursor),
    onRowClick: (_event, row) =>
      void navigate({ to: "/blog/$postId", params: { postId: row.publicId } }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2">Blog</Heading>
        {can("pages:write") ? (
          <Button
            size="small"
            variant="secondary"
            className="ml-auto"
            onClick={() => navigate({ to: "/blog/new" })}
          >
            New post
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
              heading: "No posts",
              description: "Blog posts for the active channel appear here.",
            },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
