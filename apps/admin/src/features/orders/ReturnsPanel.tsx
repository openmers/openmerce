import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Container,
  Heading,
  Skeleton,
  Text,
  toast,
} from "@openmers/ui"
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"
import { ReturnShipmentForm } from "./ReturnShipmentForm"
import { StartReturnDialog } from "./StartReturnDialog"

type Line = { id: string; name: string; quantity: number }
type ReturnRow = {
  id: string
  orderId: string
  state: "requested" | "approved" | "received" | "rejected"
  kind: "withdrawal" | "other"
  createdAt: number
}

/** Returns of one order: list plus the state actions; writes need `orders:write`. */
export function ReturnsPanel({ orderId, lines }: { orderId: string; lines: Line[] }) {
  const { can } = usePermissions()
  const canWrite = can("orders:write")
  const [startOpen, setStartOpen] = useState(false)
  const queryClient = useQueryClient()
  const query = useInfiniteQuery(
    orpc.admin.returns.list.infiniteOptions<string | undefined>({
      input: (cursor) => ({ orderId, cursor }),
      initialPageParam: undefined,
      getNextPageParam: (last) => last.nextCursor ?? undefined,
    }),
  )

  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-24 w-full" />

  const returns = query.data.pages.flatMap((page) => page.items)
  if (returns.length === 0 && !canWrite) return null

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: orpc.admin.returns.list.key({ input: { orderId } }),
    })
  }

  return (
    <Container className="flex flex-col gap-3 px-0">
      <div className="flex items-center justify-between gap-3">
        <Heading level="h3">Returns</Heading>
        {canWrite ? (
          <Button type="button" size="small" onClick={() => setStartOpen(true)}>
            Start return
          </Button>
        ) : null}
      </div>
      {returns.length === 0 ? (
        <Text size="small" className="text-muted-foreground">
          No returns yet.
        </Text>
      ) : null}
      {returns.map((item) => (
        <ReturnItem key={item.id} orderId={orderId} item={item} lines={lines} canWrite={canWrite} />
      ))}
      {query.hasNextPage ? (
        <Button
          type="button"
          size="small"
          variant="secondary"
          isLoading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Load more
        </Button>
      ) : null}

      <StartReturnDialog
        open={startOpen}
        onOpenChange={setStartOpen}
        orderId={orderId}
        lines={lines}
        onCreated={invalidate}
      />
    </Container>
  )
}

/** One return: reason and lines from `get`, with the actions its state allows. */
function ReturnItem({
  orderId,
  item,
  lines,
  canWrite,
}: {
  orderId: string
  item: ReturnRow
  lines: Line[]
  canWrite: boolean
}) {
  const queryClient = useQueryClient()
  const detail = useQuery(orpc.admin.returns.get.queryOptions({ input: { id: item.id } }))
  const [restock, setRestock] = useState<Record<string, boolean>>({})
  const names = new Map(lines.map((line) => [line.id, line.name]))

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: orpc.admin.returns.list.key({ input: { orderId } }),
    })
    void queryClient.invalidateQueries({
      queryKey: orpc.admin.returns.get.key({ input: { id: item.id } }),
    })
  }

  const action = useMutation({
    mutationFn: async (kind: "approve" | "reject" | "receive") => {
      if (kind === "approve") return api.admin.returns.approve({ id: item.id })
      if (kind === "reject") return api.admin.returns.reject({ id: item.id })
      const restockLines = detail.data?.return.lines ?? []
      return api.admin.returns.receive({
        id: item.id,
        restock: restockLines.map((line) => ({
          orderLineId: line.orderLineId,
          restockable: restock[line.orderLineId] ?? line.restockable,
        })),
      })
    },
    onSuccess: () => {
      toast.success("Return updated")
      invalidate()
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  return (
    <Container className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge size="2xsmall">{item.state}</Badge>
        <Text size="small">{item.kind}</Text>
        <Text size="small" className="text-muted-foreground">
          {formatDate(item.createdAt)}
        </Text>
      </div>

      {detail.error ? <Alert variant="error">{toApiError(detail.error).message}</Alert> : null}
      {!detail.data && !detail.error ? <Skeleton className="h-8 w-full" /> : null}
      {detail.data ? (
        <div className="flex flex-col gap-2">
          <Text size="small">Reason: {detail.data.return.reason ?? "-"}</Text>
          <ul className="flex flex-col gap-1">
            {detail.data.return.lines.map((line) => (
              <li key={line.orderLineId} className="flex items-center gap-2">
                {canWrite && item.state === "approved" ? (
                  <Checkbox
                    aria-label={`Restock ${names.get(line.orderLineId) ?? "item"}`}
                    checked={restock[line.orderLineId] ?? line.restockable}
                    onCheckedChange={(checked) =>
                      setRestock((current) => ({ ...current, [line.orderLineId]: checked }))
                    }
                  />
                ) : null}
                <Text size="small">
                  {names.get(line.orderLineId) ?? "Unknown item"} × {line.quantity}
                </Text>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {detail.data ? (
        <div className="flex flex-col gap-2">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
            {(
              [
                ["Return code", detail.data.return.returnCode],
                ["Shipment", detail.data.return.shipmentStatus],
                ["Carrier", detail.data.return.shipmentCarrier],
                ["Tracking", detail.data.return.trackingNumber],
              ] as [string, string | null][]
            ).map(([label, value]) => (
              <div key={label} className="contents">
                <dt>
                  <Text size="small" className="text-muted-foreground">
                    {label}
                  </Text>
                </dt>
                <dd>
                  <Text size="small">{value ?? "-"}</Text>
                </dd>
              </div>
            ))}
          </dl>
          {canWrite && item.state === "approved" ? (
            <ReturnShipmentForm data={detail.data.return} onSaved={invalidate} />
          ) : null}
        </div>
      ) : null}

      {canWrite && (item.state === "requested" || item.state === "approved") ? (
        <div className="flex gap-2">
          {item.state === "requested" ? (
            <Button
              type="button"
              size="small"
              isLoading={action.isPending}
              onClick={() => action.mutate("approve")}
            >
              Approve
            </Button>
          ) : null}
          {item.state === "approved" && detail.data ? (
            <Button
              type="button"
              size="small"
              isLoading={action.isPending}
              onClick={() => action.mutate("receive")}
            >
              Receive
            </Button>
          ) : null}
          <Button
            type="button"
            size="small"
            variant="danger"
            isLoading={action.isPending}
            onClick={() => action.mutate("reject")}
          >
            Reject
          </Button>
        </div>
      ) : null}
    </Container>
  )
}
