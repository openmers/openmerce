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
import type { FacetValueDetail } from "./facetsForm"

/** Confirms and deletes one value; the API's 409 means a product or variant still uses it. */
export function FacetValueDelete({
  facetCode,
  value,
}: {
  facetCode: string
  value: FacetValueDetail
}) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const remove = useMutation({
    mutationFn: () => api.admin.facets.values.delete({ facetCode, code: value.code }),
    onSuccess: () => {
      toast.success("Facet value deleted")
      void queryClient.invalidateQueries({
        queryKey: orpc.admin.facets.get.key({ input: { code: facetCode } }),
      })
      setOpen(false)
    },
    onError: (failure) => {
      setError(
        apiErrorCode(failure) === "CONFLICT"
          ? "This value is used by products or variants; remove it from them before deleting."
          : toApiError(failure).message,
      )
    },
  })

  return (
    <>
      <Button
        type="button"
        size="small"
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
            <FocusModalTitle>Delete facet value</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody>
            <FocusModalDescription>
              This permanently deletes the value &quot;{value.code}&quot;. A value still used by
              products or variants cannot be deleted.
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
