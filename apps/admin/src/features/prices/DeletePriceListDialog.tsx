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
import { apiErrorCode, toApiError } from "../../lib/apiError"
import type { PriceList } from "./priceForm"

/** Confirms deleting a non-base list; the API's 409 for base lists is surfaced in the dialog. */
export function DeletePriceListDialog({ list, onClose }: { list: PriceList; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const remove = useMutation({
    mutationFn: () => api.admin.priceLists.delete({ publicId: list.publicId }),
    onSuccess: () => {
      toast.success("Price list deleted")
      void queryClient.invalidateQueries({ queryKey: orpc.admin.priceLists.key() })
      onClose()
    },
    onError: (failure) => {
      setError(
        apiErrorCode(failure) === "CONFLICT"
          ? "This price list cannot be deleted (the base list is required)."
          : toApiError(failure).message,
      )
    },
  })

  return (
    <FocusModal open onOpenChange={(next) => (next ? undefined : onClose())}>
      <FocusModalContent>
        <FocusModalHeader>
          <FocusModalTitle>Delete price list</FocusModalTitle>
        </FocusModalHeader>
        <FocusModalBody>
          <FocusModalDescription>
            This permanently deletes “{list.name}”. Variant prices on this list are removed too.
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
  )
}
