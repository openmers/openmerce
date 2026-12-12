import {
  Alert,
  Button,
  createDataTableColumnHelper,
  DataTable,
  DataTablePagination,
  DataTableTable,
  DataTableToolbar,
  Heading,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusBadge,
  toast,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"
import { useCursorPages } from "../../lib/useCursorPages"
import { type ReviewReply, ReviewReplyControl } from "./ReviewReplyControl"

export const REVIEWS_PAGE_SIZE = 20

type ReviewStatus = "pending" | "approved" | "flagged" | "rejected"

type Row = {
  id: string
  productId: string
  rating: number
  title: string | null
  body: string
  displayName: string
  status: ReviewStatus
  verifiedPurchase: boolean
  locale: string
  source: "storefront" | "import" | "invite"
  createdAt: number
  updatedAt: number
  reply: ReviewReply
}

const statusLabel: Record<ReviewStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  flagged: "Flagged",
  rejected: "Rejected",
}

const statusColor: Record<ReviewStatus, "green" | "red" | "orange" | "blue"> = {
  pending: "orange",
  approved: "green",
  flagged: "blue",
  rejected: "red",
}

const FILTERS: ReviewStatus[] = ["pending", "approved", "rejected"]

const column = createDataTableColumnHelper<Row>()

const columns = [
  column.accessor("rating", {
    header: "Rating",
    cell: ({ row }) => <span className="tabular-nums">{row.original.rating} / 5</span>,
  }),
  column.accessor("title", {
    header: "Title",
    cell: ({ row }) => row.original.title ?? "-",
  }),
  column.accessor("body", {
    header: "Body",
    cell: ({ row }) => <span className="line-clamp-2">{row.original.body}</span>,
  }),
  column.accessor("productId", {
    header: "Product",
    cell: ({ row }) => (
      <Link
        to="/products/$productId"
        params={{ productId: row.original.productId }}
        className="txt-compact-small-plus hover:underline"
      >
        {row.original.productId}
      </Link>
    ),
  }),
  column.accessor("createdAt", {
    header: "Date",
    cell: ({ row }) => formatDate(row.original.createdAt),
  }),
  column.accessor("status", {
    header: "Status",
    cell: ({ row }) => (
      <StatusBadge color={statusColor[row.original.status]}>
        {statusLabel[row.original.status]}
      </StatusBadge>
    ),
  }),
  column.display({
    id: "actions",
    header: "",
    cell: ({ row }) => <ReviewActions review={row.original} />,
  }),
]

function ReviewActions({ review }: { review: Row }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const moderate = useMutation({
    mutationFn: (status: "approved" | "rejected") =>
      rpc.admin.reviews.moderate({ id: review.id, status }),
    onSuccess: () => {
      toast.success("Review updated")
      void queryClient.invalidateQueries({ queryKey: rpc.admin.reviews.list.key() })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  if (!can("reviews:moderate")) return null

  const busy = moderate.isPending ? moderate.variables : null
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        {review.status !== "approved" ? (
          <Button
            type="button"
            size="small"
            variant="secondary"
            isLoading={busy === "approved"}
            onClick={() => moderate.mutate("approved")}
          >
            Approve
          </Button>
        ) : null}
        {review.status !== "rejected" ? (
          <Button
            type="button"
            size="small"
            variant="danger"
            isLoading={busy === "rejected"}
            onClick={() => moderate.mutate("rejected")}
          >
            Reject
          </Button>
        ) : null}
      </div>
      <ReviewReplyControl reviewId={review.id} reply={review.reply} />
    </div>
  )
}

/** Cursor-paged moderation queue of the reviews built-in app, newest first. */
export function ReviewQueue() {
  const pages = useCursorPages(REVIEWS_PAGE_SIZE)
  const [status, setStatus] = useState<ReviewStatus>("pending")
  const query = useQuery({
    ...rpc.admin.reviews.list.queryOptions({
      input: { cursor: pages.cursor, limit: REVIEWS_PAGE_SIZE, status },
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
        <Heading level="h3">Moderation queue</Heading>
        <Select
          size="small"
          value={status}
          onValueChange={(value) => {
            setStatus(value as ReviewStatus)
            pages.reset()
          }}
        >
          <SelectTrigger aria-label="Status filter" className="ml-auto w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FILTERS.map((value) => (
              <SelectItem key={value} value={value}>
                {statusLabel[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </DataTableToolbar>
      {query.error ? (
        <Alert variant="error" className="m-6">
          {toApiError(query.error).message}
        </Alert>
      ) : (
        <DataTableTable
          emptyState={{
            empty: {
              heading: `No ${status} reviews`,
              description: "Product reviews appear here.",
            },
          }}
        />
      )}
      <DataTablePagination />
    </DataTable>
  )
}
