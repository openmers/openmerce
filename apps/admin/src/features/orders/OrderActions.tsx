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
  Text,
  Textarea,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { RpcError, rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatMoney } from "../../lib/format"
import { usePermissions } from "../../lib/permissions"

type Payment = { id: string; amount: number; state: string }
type OrderActionsProps = {
  order: { id: string; state: string; currency: string; payments: Payment[] }
}

type Dialog = { kind: "cancel" } | { kind: "capture"; payment: Payment } | { kind: "complete" }

/**
 * Money actions of one order: cancel (only while open) and capture of each `authorized` payment.
 * Both need `orders:write`; the API enforces it, the permission check only hides the actions.
 */
export function OrderActions({ order }: OrderActionsProps) {
  const { can } = usePermissions()
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [failedRefunds, setFailedRefunds] = useState(0)

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: rpc.admin.orders.key() })
  }
  const close = () => {
    setDialog(null)
    setReason("")
    setError(null)
  }
  const open = (next: Dialog) => {
    setError(null)
    setReason("")
    setDialog(next)
  }

  const cancel = useMutation({
    mutationFn: () => rpc.admin.orders.cancel({ id: order.id, reason: reason.trim() || undefined }),
    onSuccess: (result) => {
      toast.success("Order cancelled")
      setFailedRefunds(result.failedRefunds.length)
      close()
      invalidate()
    },
    onError: (failure) => setError(toApiError(failure).message),
  })
  const capture = useMutation({
    mutationFn: (payment: Payment) => rpc.admin.payments.capture({ id: payment.id }),
    onSuccess: () => {
      toast.success("Payment captured")
      close()
      invalidate()
    },
    onError: (failure) => setError(toApiError(failure).message),
  })
  const complete = useMutation({
    mutationFn: () => rpc.admin.orders.transition({ id: order.id, to: "completed" }),
    onSuccess: () => {
      toast.success("Order completed")
      close()
      invalidate()
    },
    // Show the server's refusal text; fall back to the translated code message.
    onError: (failure) =>
      setError(
        failure instanceof RpcError && failure.message
          ? failure.message
          : toApiError(failure).message,
      ),
  })

  if (!can("orders:write")) return null
  // Mirrors core's ORDER_TRANSITIONS (`placed -> completed`); the API rejects anything else.
  const canComplete = order.state === "placed"
  const canCancel = order.state === "placed"
  const authorized = order.payments.filter((payment) => payment.state === "authorized")
  // Stays visible after the refetch hides the actions of the now cancelled order.
  const warning =
    failedRefunds > 0 ? (
      <Alert variant="warning" dismissible className="w-full">
        Order cancelled, but {failedRefunds} refund{failedRefunds === 1 ? "" : "s"} failed: refund
        manually.
      </Alert>
    ) : null
  if (!canCancel && !canComplete && authorized.length === 0) return warning

  return (
    <div className="flex flex-wrap items-center gap-2">
      {warning}
      {canComplete ? (
        <Button type="button" size="small" onClick={() => open({ kind: "complete" })}>
          Complete order
        </Button>
      ) : null}
      {canCancel ? (
        <Button
          type="button"
          size="small"
          variant="secondary"
          onClick={() => open({ kind: "cancel" })}
        >
          Cancel order
        </Button>
      ) : null}
      {authorized.map((payment) => (
        <Button
          key={payment.id}
          type="button"
          size="small"
          onClick={() => open({ kind: "capture", payment })}
        >
          Capture {formatMoney(payment.amount, order.currency)}
        </Button>
      ))}
      {dialog ? (
        <FocusModal open onOpenChange={(next) => (next ? undefined : close())}>
          <FocusModalContent>
            <FocusModalHeader>
              <FocusModalTitle>
                {dialog.kind === "cancel"
                  ? "Cancel order"
                  : dialog.kind === "complete"
                    ? "Complete order"
                    : "Capture payment"}
              </FocusModalTitle>
            </FocusModalHeader>
            <FocusModalBody className="flex flex-col gap-3">
              <FocusModalDescription>
                {dialog.kind === "cancel"
                  ? "Cancelling releases the reserved stock and refunds any settled amounts. This cannot be undone."
                  : dialog.kind === "complete"
                    ? `Mark order ${order.id} as completed? This closes the open state and cannot be undone.`
                    : `Capture ${formatMoney(dialog.payment.amount, order.currency)} from this authorized payment?`}
              </FocusModalDescription>
              {dialog.kind === "cancel" ? (
                <Textarea
                  aria-label="Cancellation reason"
                  placeholder="Reason (optional)"
                  rows={3}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              ) : null}
              {error ? <Alert variant="error">{error}</Alert> : null}
              <Text size="small" className="text-muted-foreground">
                {dialog.kind === "capture" ? `Payment ${dialog.payment.id}` : `Order ${order.id}`}
              </Text>
            </FocusModalBody>
            <FocusModalFooter>
              <FocusModalClose asChild>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={cancel.isPending || capture.isPending || complete.isPending}
                >
                  Keep
                </Button>
              </FocusModalClose>
              {dialog.kind === "cancel" ? (
                <Button type="button" isLoading={cancel.isPending} onClick={() => cancel.mutate()}>
                  Cancel order
                </Button>
              ) : dialog.kind === "complete" ? (
                <Button
                  type="button"
                  isLoading={complete.isPending}
                  onClick={() => complete.mutate()}
                >
                  Complete order
                </Button>
              ) : (
                <Button
                  type="button"
                  isLoading={capture.isPending}
                  onClick={() => capture.mutate(dialog.payment)}
                >
                  Capture payment
                </Button>
              )}
            </FocusModalFooter>
          </FocusModalContent>
        </FocusModal>
      ) : null}
    </div>
  )
}
