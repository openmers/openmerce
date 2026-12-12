import {
  Alert,
  Button,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  DataTableTable,
  Prompt,
  PromptAction,
  PromptCancel,
  PromptContent,
  PromptDescription,
  PromptFooter,
  PromptHeader,
  PromptTitle,
  toast,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatBytes, formatDate } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"
import { useCursorPages } from "../../lib/useCursorPages"
import { MediaToolbar } from "./MediaToolbar"

const PAGE_SIZE = 20
// The API answers IN_USE as CONFLICT; on delete that always means something still references it.
const IN_USE = "This file is still used by a product, digital file, fulfillment or poster."

type Row = {
  id: string
  bucket: "public" | "private"
  mime: string | null
  bytes: number | null
  image: { url: string } | null
  createdAt: number
}

const column = createDataTableColumnHelper<Row>()

/** Media library: newest files first, with delete for files nothing references. */
export function MediaPage() {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canDelete = can("media:write")
  const pages = useCursorPages(PAGE_SIZE)
  const [removeId, setRemoveId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mime, setMime] = useState<string | undefined>(undefined)
  const query = useQuery({
    ...rpc.admin.media.list.queryOptions({
      input: { cursor: pages.cursor, limit: PAGE_SIZE, mime },
    }),
    placeholderData: keepPreviousData,
  })
  const remove = useMutation({
    mutationFn: (id: string) => rpc.admin.media.delete({ id }),
    onSuccess: () => {
      toast.success("File deleted")
      setRemoveId(null)
      void queryClient.invalidateQueries({ queryKey: rpc.admin.media.key() })
    },
    onError: (failure) => {
      const apiError = toApiError(failure)
      setRemoveId(null)
      setError(apiError.code === "CONFLICT" ? IN_USE : apiError.message)
    },
  })

  const columns = [
    column.display({
      id: "preview",
      header: "Preview",
      cell: ({ row }) =>
        row.original.image && row.original.mime?.startsWith("image/") ? (
          <img
            src={row.original.image.url}
            alt=""
            className="size-10 rounded-md bg-muted object-cover"
          />
        ) : (
          <span className="txt-compact-small text-fg-subtle">{row.original.mime ?? "File"}</span>
        ),
    }),
    column.accessor("id", { header: "File" }),
    column.accessor("bytes", {
      header: "Size",
      cell: ({ row }) => (row.original.bytes === null ? "-" : formatBytes(row.original.bytes)),
    }),
    column.accessor("createdAt", {
      header: "Created",
      cell: ({ row }) => formatDate(row.original.createdAt),
    }),
    ...(canDelete
      ? [
          column.display({
            id: "actions",
            header: "",
            cell: ({ row }) => (
              <Button
                size="small"
                variant="danger"
                aria-label={`Delete ${row.original.id}`}
                onClick={() => {
                  setError(null)
                  setRemoveId(row.original.id)
                }}
              >
                Delete
              </Button>
            ),
          }),
        ]
      : []),
  ]

  const instance = useDataTable({
    data: query.data?.items ?? [],
    columns,
    getRowId: (row) => row.id,
    isLoading: query.isPending,
    pagination: pages.pagination(query.data?.nextCursor),
    hasNextPage: Boolean(query.data?.nextCursor),
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <MediaToolbar
        mime={mime}
        onMimeChange={(next) => {
          setMime(next)
          pages.reset()
        }}
      />
      {error ? (
        <Alert variant="error" className="mx-6 mb-4">
          {error}
        </Alert>
      ) : null}
      {query.error ? (
        <Alert variant="error" className="m-6">
          {toApiError(query.error).message}
        </Alert>
      ) : (
        <DataTableTable
          emptyState={{
            empty: { heading: "No files", description: "Uploaded files appear here." },
          }}
        />
      )}
      <DataTablePagination />
      <Prompt open={removeId !== null} onOpenChange={(open) => !open && setRemoveId(null)}>
        <PromptContent>
          <PromptHeader>
            <PromptTitle>Delete file?</PromptTitle>
            <PromptDescription>
              The file is removed permanently. Files still in use cannot be deleted.
            </PromptDescription>
          </PromptHeader>
          <PromptFooter>
            <PromptCancel disabled={remove.isPending}>Keep</PromptCancel>
            <PromptAction
              isLoading={remove.isPending}
              onClick={() => removeId && remove.mutate(removeId)}
            >
              Delete
            </PromptAction>
          </PromptFooter>
        </PromptContent>
      </Prompt>
    </DataTable>
  )
}
