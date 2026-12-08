import { Alert, Button, Container, Heading, Skeleton, Text } from "@openmers/ui"
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { ReturnItem } from "./ReturnItem"
import { StartReturnDialog } from "./StartReturnDialog"

type Line = { id: string; name: string; quantity: number }

/** Returns of one order: list plus the state actions; writes need `orders:write`. */
export function ReturnsPanel({
  orderId,
  lines,
  currency,
}: {
  orderId: string
  lines: Line[]
  currency: string
}) {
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
        <ReturnItem
          key={item.id}
          orderId={orderId}
          item={item}
          lines={lines}
          currency={currency}
          canWrite={canWrite}
        />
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
