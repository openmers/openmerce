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
import type { FacetListItem } from "./facetsForm"

export const FACETS_PAGE_SIZE = 20

const column = createDataTableColumnHelper<FacetListItem>()
const columns = [
  column.accessor("code", { header: "Code" }),
  column.accessor("private", {
    header: "Visibility",
    cell: ({ row }) =>
      row.original.private ? (
        <Badge size="2xsmall">Private</Badge>
      ) : (
        <Text size="small" className="text-muted-foreground">
          Public
        </Text>
      ),
  }),
]

/** Facets of the active channel plus unassigned ones; cursor paginated like the other lists. */
export function FacetsPage() {
  const pages = useCursorPages(FACETS_PAGE_SIZE)
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [q, setQ] = useState("")
  const query = useQuery({
    ...rpc.admin.facets.list.queryOptions({
      input: { cursor: pages.cursor, limit: FACETS_PAGE_SIZE, q: q.trim() || undefined },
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
    search: {
      state: q,
      onSearchChange: (next) => {
        setQ(next)
        pages.reset()
      },
    },
    onRowClick: (_event, row) =>
      void navigate({
        to: "/settings/facets/$facetCode",
        params: { facetCode: row.code },
      }),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h2" className="mr-auto">
          Facets
        </Heading>
        <DataTableSearch className="w-64 min-w-0 max-w-full" placeholder="Search name or code" />
        {can("products:write") ? (
          <Button
            size="small"
            variant="secondary"
            onClick={() => navigate({ to: "/settings/facets/new" })}
          >
            New facet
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
              heading: "No facets",
              description: "Facets for the active channel appear here.",
            },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
