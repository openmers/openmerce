import {
  Alert,
  createDataTableColumnHelper,
  createDataTableCommandHelper,
  DataTable,
  DataTableCommandBar,
  DataTablePagination,
  type DataTableRowSelectionState,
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
  toast,
  useDataTable,
} from "@openmers/ui"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { apiErrorCode, toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"
import { useCursorPages } from "../../lib/useCursorPages"
import { ReviewActions } from "./ReviewActions"
import { ReviewRatingSelect } from "./ReviewRatingSelect"
import type { ReviewReply } from "./ReviewReplyControl"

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

const FILTERS: ReviewStatus[] = ["pending", "approved", "flagged", "rejected"]

const column = createDataTableColumnHelper<Row>()
const command = createDataTableCommandHelper().command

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
const selectableColumns = [column.select(), ...columns]

/** Cursor-paged moderation queue of the reviews built-in app, newest first. */
export function ReviewQueue() {
  const pages = useCursorPages(REVIEWS_PAGE_SIZE)
  const [status, setStatus] = useState<ReviewStatus>("pending")
  const [rating, setRating] = useState<number | undefined>()
  const [q, setQ] = useState("")
  const [selection, setSelection] = useState<DataTableRowSelectionState>({})
  const refilter = () => {
    setSelection({})
    pages.reset()
  }
  const canModerate = usePermissions().can("reviews:moderate")
  const queryClient = useQueryClient()
  const moderateMany = useMutation({
    mutationFn: (next: "approved" | "rejected") =>
      rpc.admin.reviews.moderateMany({ ids: Object.keys(selection), status: next }),
    onSuccess: (result) => {
      toast.success(`${result.changed} review${result.changed === 1 ? "" : "s"} updated`)
      setSelection({})
      void queryClient.invalidateQueries({ queryKey: rpc.admin.reviews.list.key() })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })
  const query = useQuery({
    ...rpc.admin.reviews.list.queryOptions({
      input: {
        cursor: pages.cursor,
        limit: REVIEWS_PAGE_SIZE,
        status,
        rating,
        q: q.trim() || undefined,
      },
    }),
    placeholderData: keepPreviousData,
  })
  const instance = useDataTable({
    data: query.data?.items ?? [],
    columns: canModerate ? selectableColumns : columns,
    getRowId: (row) => row.id,
    isLoading: query.isPending,
    pagination: pages.pagination(query.data?.nextCursor),
    hasNextPage: Boolean(query.data?.nextCursor),
    search: {
      state: q,
      onSearchChange: (next) => {
        setQ(next)
        refilter()
      },
    },
    rowSelection: canModerate
      ? { state: selection, onRowSelectionChange: setSelection, enableRowSelection: true }
      : undefined,
    commands: canModerate
      ? [
          command({
            label: "Approve selected",
            shortcut: "a",
            action: () => moderateMany.mutate("approved"),
          }),
          command({
            label: "Reject selected",
            shortcut: "r",
            action: () => moderateMany.mutate("rejected"),
          }),
        ]
      : undefined,
  })

  return (
    <DataTable instance={instance} className="rounded-lg bg-card shadow-elevation-card-rest">
      <DataTableToolbar className="flex-wrap gap-2">
        <Heading level="h3" className="mr-auto">
          Moderation queue
        </Heading>
        <DataTableSearch
          className="w-64 min-w-0 max-w-full"
          placeholder="Search product, title or text"
        />
        <ReviewRatingSelect
          value={rating}
          onChange={(next) => {
            setRating(next)
            refilter()
          }}
        />
        <Select
          size="small"
          value={status}
          onValueChange={(value) => {
            setStatus(value as ReviewStatus)
            refilter()
          }}
        >
          <SelectTrigger aria-label="Status filter" className="w-36">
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
          {apiErrorCode(query.error) === "NOT_FOUND"
            ? "Reviews are turned off. Turn them on above to moderate."
            : toApiError(query.error).message}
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
      <DataTableCommandBar selectedLabel={(count) => `${count} selected`} />
    </DataTable>
  )
}
