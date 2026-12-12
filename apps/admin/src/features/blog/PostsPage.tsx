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
import { useCursorPages } from "../../lib/useCursorPages"
import type { PostListItem } from "./postsForm"

export const POSTS_PAGE_SIZE = 100

const ALL = "all"
type PostStatus = "draft" | "published"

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
  const [status, setStatus] = useState<PostStatus | undefined>()
  const [q, setQ] = useState("")
  const query = useQuery({
    ...rpc.admin.posts.list.queryOptions({
      input: { cursor: posts.cursor, limit: POSTS_PAGE_SIZE, status, q: q.trim() || undefined },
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
    search: {
      state: q,
      onSearchChange: (next) => {
        setQ(next)
        posts.reset()
      },
    },
    onRowClick: (_event, row) =>
      void navigate({ to: "/blog/$postId", params: { postId: row.publicId } }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2" className="mr-auto">
          Blog
        </Heading>
        <DataTableSearch className="w-64 min-w-0 max-w-full" placeholder="Search title" />
        <Select
          size="small"
          value={status ?? ALL}
          onValueChange={(value) => {
            setStatus(value === ALL ? undefined : (value as PostStatus))
            posts.reset()
          }}
        >
          <SelectTrigger aria-label="Status filter" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="published">Published</SelectItem>
          </SelectContent>
        </Select>
        {can("pages:write") ? (
          <Button size="small" variant="secondary" onClick={() => navigate({ to: "/blog/new" })}>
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
