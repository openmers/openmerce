import {
  Alert,
  Badge,
  Button,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  DataTableSearch,
  DataTableTable,
  DataTableToolbar,
  Heading,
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
import type { CollectionListItem } from "./collectionsForm"

export const COLLECTIONS_PAGE_SIZE = 100

type Row = CollectionListItem & { depth: number }

const column = createDataTableColumnHelper<Row>()
const columns = [
  column.accessor("name", {
    header: "Name",
    cell: ({ row }) => (
      <span className={row.original.depth === 0 ? undefined : "pl-4"}>
        {row.original.name || "—"}
      </span>
    ),
  }),
  column.accessor("slug", { header: "Slug" }),
  column.accessor("productCount", {
    header: "Products",
    cell: ({ row }) => <Badge size="2xsmall">{row.original.productCount}</Badge>,
  }),
  column.accessor("parentId", {
    header: "Parent",
    cell: ({ row }) =>
      row.original.parentId ? (
        <Text size="small" className="text-muted-foreground">
          {row.original.parentId}
        </Text>
      ) : (
        <Text size="small" className="text-muted-foreground">
          Root
        </Text>
      ),
  }),
]

/** Depth within the loaded page: roots first, children indented one step. */
function withDepth(items: CollectionListItem[]): Row[] {
  const byId = new Map(items.map((item) => [item.publicId, item]))
  const depthOf = (item: CollectionListItem, seen = new Set<string>()): number => {
    if (!item.parentId || seen.has(item.publicId)) return 0
    const parent = byId.get(item.parentId)
    if (!parent) return 1
    seen.add(item.publicId)
    return Math.min(2, depthOf(parent, seen) + 1)
  }
  return items.map((item) => ({ ...item, depth: depthOf(item) }))
}

/** Collections of the active channel, shown as an indented tree with product counts. */
export function CollectionsPage() {
  const pages = useCursorPages(COLLECTIONS_PAGE_SIZE)
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [q, setQ] = useState("")
  const query = useQuery({
    ...rpc.admin.collections.list.queryOptions({
      input: { cursor: pages.cursor, limit: COLLECTIONS_PAGE_SIZE, q: q.trim() || undefined },
    }),
    placeholderData: keepPreviousData,
  })
  const instance = useDataTable({
    data: withDepth(query.data?.items ?? []),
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
      void navigate({
        to: "/collections/$collectionId",
        params: { collectionId: row.publicId },
      }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2" className="mr-auto">
          Collections
        </Heading>
        <DataTableSearch className="w-64 min-w-0 max-w-full" placeholder="Search name or slug" />
        {can("products:write") ? (
          <Button
            size="small"
            variant="secondary"
            onClick={() => navigate({ to: "/collections/new" })}
          >
            New collection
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
              heading: "No collections",
              description: "Collections for the active channel appear here.",
            },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
