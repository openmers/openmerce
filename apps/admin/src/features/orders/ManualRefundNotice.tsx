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
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { formatMoney } from "../../lib/format"

/**
 * A received return whose payment method cannot refund through the provider: remind the admin to
 * pay it back and record it. The key is the one the refund job uses, so it is counted once.
 */
export function ManualRefundNotice({
  orderId,
  returnId,
  due,
  currency,
  canWrite,
  onRecorded,
}: {
  orderId: string
  returnId: string
  due: { paymentId: string; amount: number }
  currency: string
  canWrite: boolean
  onRecorded: () => void
}) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const amount = formatMoney(due.amount, currency)

  const record = useMutation({
    mutationFn: () =>
      api.admin.payments.refund({
        id: due.paymentId,
        amount: due.amount,
        idempotencyKey: `return:${returnId}:${due.paymentId}`,
        reason: "return received",
      }),
    onSuccess: () => {
      toast.success("Refund recorded")
      setOpen(false)
      onRecorded()
      void queryClient.invalidateQueries({
        queryKey: orpc.admin.orders.get.key({ input: { id: orderId } }),
      })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  return (
    <div className="flex flex-col gap-2">
      <Alert variant="warning">
        This payment method cannot refund automatically. Pay {amount} back outside the system, then
        record it.
      </Alert>
      {canWrite ? (
        <div>
          <Button type="button" size="small" onClick={() => setOpen(true)}>
            Record refund
          </Button>
        </div>
      ) : null}
      <FocusModal open={open} onOpenChange={setOpen}>
        <FocusModalContent>
          <FocusModalHeader>
            <FocusModalTitle>Record refund</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody className="p-6">
            <FocusModalDescription>
              Record the {amount} paid back outside the system. This does not contact the payment
              provider.
            </FocusModalDescription>
          </FocusModalBody>
          <FocusModalFooter>
            <FocusModalClose asChild>
              <Button type="button" variant="secondary" disabled={record.isPending}>
                Cancel
              </Button>
            </FocusModalClose>
            <Button type="button" isLoading={record.isPending} onClick={() => record.mutate()}>
              Record refund
            </Button>
          </FocusModalFooter>
        </FocusModalContent>
      </FocusModal>
    </div>
  )
}
