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
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { apiErrorCode, toApiError } from "../../lib/apiError"

/** Confirms and deletes an unused shipping method; an in-use method must be unassigned instead. */
export function ShippingMethodDelete({ publicId }: { publicId: string }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const remove = useMutation({
    mutationFn: () => api.admin.shippingMethods.delete({ publicId }),
    onSuccess: () => {
      toast.success("Shipping method deleted")
      void queryClient.invalidateQueries({ queryKey: orpc.admin.shippingMethods.key() })
      void navigate({ to: "/settings/shipping" })
    },
    onError: (failure) => {
      setError(
        apiErrorCode(failure) === "CONFLICT"
          ? "This shipping method is in use: remove it from channels instead of deleting."
          : toApiError(failure).message,
      )
    },
  })

  return (
    <>
      <Button
        type="button"
        variant="danger"
        onClick={() => {
          setError(null)
          setOpen(true)
        }}
      >
        Delete
      </Button>
      <FocusModal open={open} onOpenChange={setOpen}>
        <FocusModalContent>
          <FocusModalHeader>
            <FocusModalTitle>Delete shipping method</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody>
            <FocusModalDescription>
              This permanently deletes the shipping method. A method that has been used in a cart or
              order cannot be deleted; remove it from channels instead.
            </FocusModalDescription>
            {error ? (
              <Alert variant="error" className="mt-3">
                {error}
              </Alert>
            ) : null}
          </FocusModalBody>
          <FocusModalFooter>
            <FocusModalClose asChild>
              <Button type="button" variant="secondary" disabled={remove.isPending}>
                Cancel
              </Button>
            </FocusModalClose>
            <Button
              type="button"
              variant="danger"
              isLoading={remove.isPending}
              onClick={() => remove.mutate()}
            >
              Delete
            </Button>
          </FocusModalFooter>
        </FocusModalContent>
      </FocusModal>
    </>
  )
}
