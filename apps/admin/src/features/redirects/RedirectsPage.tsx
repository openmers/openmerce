import {
  Alert,
  Badge,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  DataTableTable,
  DataTableToolbar,
  Heading,
  Text,
  toast,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { useCursorPages } from "../../lib/useCursorPages"
import { RedirectCreateForm } from "./RedirectCreateForm"
import { RedirectDelete } from "./RedirectDelete"
import { RedirectImportForm } from "./RedirectImportForm"
import {
  emptyRedirect,
  parseImport,
  type RedirectFormValues,
  type RedirectListItem,
  toCreateInput,
  validateRedirect,
} from "./redirectsForm"

export const REDIRECTS_PAGE_SIZE = 20

const column = createDataTableColumnHelper<RedirectListItem>()
const columns = [
  column.accessor("fromPath", { header: "From" }),
  column.accessor("toPath", { header: "To" }),
  column.accessor("status", {
    header: "Status",
    cell: ({ row }) => <Badge size="2xsmall">{row.original.status}</Badge>,
  }),
  column.accessor("source", {
    header: "Source",
    cell: ({ row }) => (
      <Text size="small" className="text-muted-foreground">
        {row.original.source}
      </Text>
    ),
  }),
  column.display({
    id: "actions",
    header: "",
    cell: ({ row }) => <RedirectDelete fromPath={row.original.fromPath} />,
  }),
]

/** Settings → Redirects: manual entries, bulk import and delete for the active channel. */
export function RedirectsPage() {
  const pages = useCursorPages(REDIRECTS_PAGE_SIZE)
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canWrite = can("settings:write")
  const [values, setValues] = useState<RedirectFormValues>(emptyRedirect)
  const [error, setError] = useState<string | null>(null)
  const [importText, setImportText] = useState("")

  const query = useQuery({
    ...orpc.admin.redirects.list.queryOptions({
      input: { cursor: pages.cursor, limit: REDIRECTS_PAGE_SIZE },
    }),
    placeholderData: keepPreviousData,
  })
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: orpc.admin.redirects.key() })
  }
  const create = useMutation({
    mutationFn: (input: RedirectFormValues) => api.admin.redirects.create(toCreateInput(input)),
    onSuccess: () => {
      toast.success("Redirect added")
      setValues(emptyRedirect())
      setError(null)
      pages.reset()
      invalidate()
    },
    onError: (failure) => setError(toApiError(failure).message),
  })
  const importRows = useMutation({
    mutationFn: (text: string) => api.admin.redirects.import(parseImport(text)),
    onSuccess: (result) => {
      toast.success(`Import: ${result.created} created, ${result.skipped} skipped`)
      setImportText("")
      pages.reset()
      invalidate()
    },
    onError: (failure) => toast.error(toApiError(failure).message),
  })

  const instance = useDataTable({
    data: query.data?.items ?? [],
    columns,
    getRowId: (row) => row.fromPath,
    isLoading: query.isPending,
    pagination: pages.pagination(query.data?.nextCursor),
    hasNextPage: Boolean(query.data?.nextCursor),
  })

  return (
    <div className="flex flex-col gap-4">
      <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
        <DataTableToolbar>
          <Heading level="h2">Redirects</Heading>
        </DataTableToolbar>
        {query.error ? (
          <Alert variant="error" className="m-6">
            {toApiError(query.error).message}
          </Alert>
        ) : (
          <DataTableTable
            emptyState={{
              empty: {
                heading: "No redirects",
                description: "Manual and imported redirects for the active channel appear here.",
              },
            }}
          />
        )}
        <DataTablePagination />
      </DataTable>
      <RedirectCreateForm
        values={values}
        error={error}
        canSave={canWrite}
        pending={create.isPending}
        onChange={setValues}
        onSubmit={() => {
          const found = validateRedirect(values)
          setError(found)
          if (!found) create.mutate(values)
        }}
      />
      {canWrite ? (
        <RedirectImportForm
          text={importText}
          canImport={canWrite}
          pending={importRows.isPending}
          onChange={setImportText}
          onSubmit={() => importRows.mutate(importText)}
        />
      ) : null}
    </div>
  )
}
