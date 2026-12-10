import {
  Alert,
  Button,
  FocusModal,
  FocusModalBody,
  FocusModalClose,
  FocusModalContent,
  FocusModalDescription,
  FocusModalFooter,
  FocusModalHeader,
  FocusModalTitle,
  Heading,
  Text,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatDate, formatMoney } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"

type PendingTransfer = {
  id: string
  email: string | null
  amount: number
  currency: string
  created: number
  expires: number
}

/** Bank-transfer reservations waiting for money; only a manual transfer can be confirmed here. */
export function PendingTransfersCard() {
  const { can } = usePermissions()
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<PendingTransfer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const query = useQuery(rpc.admin.payments.pendingTransfers.queryOptions())
  const confirm = useMutation({
    mutationFn: (reservation: string) => rpc.admin.payments.confirmTransfer({ reservation }),
    onSuccess: (result) => {
      toast.success(result.created ? `Order ${result.number} created` : "Transfer already settled")
      setSelected(null)
      void queryClient.invalidateQueries({
        queryKey: rpc.admin.payments.pendingTransfers.key(),
      })
      void queryClient.invalidateQueries({ queryKey: rpc.admin.orders.key() })
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  if (query.error) {
    return <Alert variant="error">{toApiError(query.error).message}</Alert>
  }
  const items = query.data?.items ?? []
  if (items.length === 0) return null

  return (
    <div className="rounded-lg bg-card p-6 shadow-elevation-card-rest">
      <Heading level="h2">Bank transfers</Heading>
      <Text size="small" className="mt-2 text-muted-foreground">
        Unpaid manual transfers reserve stock until they are confirmed or expire.
      </Text>
      <div className="mt-4 flex flex-col gap-3">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex flex-wrap items-center gap-3 border-t border-border pt-3"
          >
            <div className="min-w-0 flex-1">
              <Text size="small" weight="plus">
                {item.id}
              </Text>
              <Text size="small" className="text-muted-foreground">
                {item.email ?? "Guest"} · {formatDate(item.created)}
              </Text>
            </div>
            <Text size="small">{formatMoney(item.amount, item.currency)}</Text>
            <Text size="small" className="text-muted-foreground">
              Expires {formatDate(item.expires)}
            </Text>
            {can("orders:write") ? (
              <Button
                type="button"
                size="small"
                variant="secondary"
                onClick={() => {
                  setError(null)
                  setSelected(item)
                }}
              >
                Confirm received
              </Button>
            ) : null}
          </div>
        ))}
      </div>
      {selected ? (
        <FocusModal open onOpenChange={(next) => (next ? undefined : setSelected(null))}>
          <FocusModalContent>
            <FocusModalHeader>
              <FocusModalTitle>Confirm bank transfer</FocusModalTitle>
            </FocusModalHeader>
            <FocusModalBody>
              <FocusModalDescription>
                Mark {selected.id} as received and settle its reservation into an order.
              </FocusModalDescription>
              {error ? (
                <Alert variant="error" className="mt-3">
                  {error}
                </Alert>
              ) : null}
            </FocusModalBody>
            <FocusModalFooter>
              <FocusModalClose asChild>
                <Button type="button" variant="secondary" disabled={confirm.isPending}>
                  Cancel
                </Button>
              </FocusModalClose>
              <Button
                type="button"
                isLoading={confirm.isPending}
                onClick={() => confirm.mutate(selected.id)}
              >
                Confirm received
              </Button>
            </FocusModalFooter>
          </FocusModalContent>
        </FocusModal>
      ) : null}
    </div>
  )
}
