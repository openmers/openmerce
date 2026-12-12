import {
  Alert,
  Badge,
  Button,
  Container,
  Heading,
  Prompt,
  PromptAction,
  PromptCancel,
  PromptContent,
  PromptDescription,
  PromptFooter,
  PromptHeader,
  PromptTitle,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Text,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { statusLabel } from "../../lib/statusLabel"
import { CreateShipmentDialog } from "./CreateShipmentDialog"

type Line = { id: string; name: string; quantity: number }

/** Shipments of one order: list, create, and the state buttons; writes need `orders:write`. */
export function FulfillmentPanel({ orderId, lines }: { orderId: string; lines: Line[] }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canWrite = can("orders:write")
  const query = useQuery(rpc.admin.fulfillments.list.queryOptions({ input: { orderId } }))
  const [open, setOpen] = useState(false)
  const [cancelId, setCancelId] = useState<string | null>(null)

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: rpc.admin.fulfillments.list.key({ input: { orderId } }),
    })
    void queryClient.invalidateQueries({
      queryKey: rpc.admin.orders.get.key({ input: { id: orderId } }),
    })
  }

  const action = useMutation({
    mutationFn: async (input: { kind: "shipped" | "delivered" | "cancel"; id: string }) => {
      if (input.kind === "shipped") return rpc.admin.fulfillments.markShipped({ id: input.id })
      if (input.kind === "delivered") return rpc.admin.fulfillments.markDelivered({ id: input.id })
      return rpc.admin.fulfillments.cancel({ id: input.id })
    },
    onSuccess: () => {
      toast.success("Shipment updated")
      setCancelId(null)
      invalidate()
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-24 w-full" />

  return (
    <Container className="flex flex-col gap-3 px-0">
      <div className="flex items-center justify-between gap-3">
        <Heading level="h3">Shipments</Heading>
        {canWrite ? (
          <Button type="button" size="small" onClick={() => setOpen(true)}>
            Create shipment
          </Button>
        ) : null}
      </div>

      {query.data.items.length === 0 ? (
        <Text size="small" className="text-muted-foreground">
          No shipments yet.
        </Text>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>State</TableHeaderCell>
              <TableHeaderCell>Carrier</TableHeaderCell>
              <TableHeaderCell>Tracking</TableHeaderCell>
              <TableHeaderCell className="text-right">Actions</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {query.data.items.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  <Badge size="2xsmall">{statusLabel(item.state)}</Badge>
                </TableCell>
                <TableCell>{item.carrier ?? "-"}</TableCell>
                <TableCell>{item.trackingNumber ?? "-"}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    {canWrite && item.state === "pending" ? (
                      <Button
                        type="button"
                        size="small"
                        variant="secondary"
                        onClick={() => action.mutate({ kind: "shipped", id: item.id })}
                      >
                        Mark shipped
                      </Button>
                    ) : null}
                    {canWrite && item.state === "shipped" ? (
                      <Button
                        type="button"
                        size="small"
                        onClick={() => action.mutate({ kind: "delivered", id: item.id })}
                      >
                        Mark delivered
                      </Button>
                    ) : null}
                    {canWrite && item.state === "pending" ? (
                      <Button
                        type="button"
                        size="small"
                        variant="danger"
                        onClick={() => setCancelId(item.id)}
                      >
                        Cancel
                      </Button>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <CreateShipmentDialog
        open={open}
        onOpenChange={setOpen}
        orderId={orderId}
        lines={lines}
        onCreated={invalidate}
      />

      <Prompt open={cancelId !== null} onOpenChange={(value) => !value && setCancelId(null)}>
        <PromptContent>
          <PromptHeader>
            <PromptTitle>Cancel shipment?</PromptTitle>
            <PromptDescription>
              The committed stock is put back on hand. This cannot be undone.
            </PromptDescription>
          </PromptHeader>
          <PromptFooter>
            <PromptCancel disabled={action.isPending}>Keep</PromptCancel>
            <PromptAction
              isLoading={action.isPending}
              onClick={() => cancelId && action.mutate({ kind: "cancel", id: cancelId })}
            >
              Cancel shipment
            </PromptAction>
          </PromptFooter>
        </PromptContent>
      </Prompt>
    </Container>
  )
}
