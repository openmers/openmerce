import {
  Alert,
  Button,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  DataTableTable,
  DataTableToolbar,
  FocusModal,
  FocusModalBody,
  FocusModalClose,
  FocusModalContent,
  FocusModalDescription,
  FocusModalFooter,
  FocusModalHeader,
  FocusModalTitle,
  Heading,
  Tabs,
  TabsList,
  TabsTrigger,
  toast,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"
import { useCursorPages } from "../../lib/useCursorPages"

export const OUTBOX_PAGE_SIZE = 20

type OutboxStatus = "pending" | "failed" | "dead"

const STATUSES: { value: OutboxStatus; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "failed", label: "Failed" },
  { value: "dead", label: "Dead" },
]

type Row = {
  id: string
  kind: string
  topic: string
  status: OutboxStatus
  attempts: number
  lastError: string | null
  nextAttemptAt: number
  updatedAt: number
}

const column = createDataTableColumnHelper<Row>()
const columns = [
  column.accessor("kind", { header: "Kind" }),
  column.accessor("topic", { header: "Topic" }),
  column.accessor("status", {
    header: "Status",
    cell: ({ row }) => <span className="capitalize">{row.original.status}</span>,
  }),
  column.accessor("attempts", {
    header: "Attempts",
    cell: ({ row }) => <span className="tabular-nums">{row.original.attempts}</span>,
  }),
  column.accessor("lastError", {
    header: "Last error",
    cell: ({ row }) => row.original.lastError ?? "-",
  }),
  column.accessor("updatedAt", {
    header: "Updated",
    cell: ({ row }) => formatDate(row.original.updatedAt),
  }),
  column.display({
    id: "actions",
    header: "",
    cell: ({ row }) => <RequeueAction row={row.original} />,
  }),
]

function RequeueAction({ row }: { row: Row }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const requeue = useMutation({
    mutationFn: () => api.admin.outbox.requeue({ id: row.id }),
    onSuccess: () => {
      toast.success("Job requeued")
      void queryClient.invalidateQueries({ queryKey: orpc.admin.outbox.key() })
      setOpen(false)
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  if (!can("outbox:write") || row.status !== "dead") return null

  return (
    <>
      <Button
        type="button"
        size="small"
        variant="secondary"
        onClick={() => {
          setError(null)
          setOpen(true)
        }}
      >
        Requeue
      </Button>
      <FocusModal open={open} onOpenChange={setOpen}>
        <FocusModalContent>
          <FocusModalHeader>
            <FocusModalTitle>Requeue dead job</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody>
            <FocusModalDescription>
              This puts the {row.kind} job “{row.topic}” back in the queue; its retry counter
              restarts.
            </FocusModalDescription>
            {error ? (
              <Alert variant="error" className="mt-3">
                {error}
              </Alert>
            ) : null}
          </FocusModalBody>
          <FocusModalFooter>
            <FocusModalClose asChild>
              <Button type="button" variant="secondary" disabled={requeue.isPending}>
                Cancel
              </Button>
            </FocusModalClose>
            <Button type="button" isLoading={requeue.isPending} onClick={() => requeue.mutate()}>
              Requeue
            </Button>
          </FocusModalFooter>
        </FocusModalContent>
      </FocusModal>
    </>
  )
}

/** Settings → Outbox: pending, failed and dead jobs for the active channel, without payload bodies. */
export function OutboxPage() {
  const pages = useCursorPages(OUTBOX_PAGE_SIZE)
  const [status, setStatus] = useState<OutboxStatus>("dead")
  const query = useQuery({
    ...orpc.admin.outbox.list.queryOptions({
      input: { cursor: pages.cursor, limit: OUTBOX_PAGE_SIZE, status },
    }),
    placeholderData: keepPreviousData,
  })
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
      <DataTableToolbar className="gap-2">
        <Heading level="h2">Outbox</Heading>
        <Tabs
          value={status}
          onValueChange={(value) => {
            setStatus(value as OutboxStatus)
            pages.reset()
          }}
          className="ml-auto"
        >
          <TabsList>
            {STATUSES.map((option) => (
              <TabsTrigger key={option.value} value={option.value}>
                {option.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </DataTableToolbar>
      {query.error ? (
        <Alert variant="error" className="m-6">
          {toApiError(query.error).message}
        </Alert>
      ) : (
        <DataTableTable
          emptyState={{
            empty: { heading: `No ${status} jobs`, description: "Outbox jobs appear here." },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
