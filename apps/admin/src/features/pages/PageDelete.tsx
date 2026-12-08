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
import { toApiError } from "../../lib/apiError"

/** Confirms and soft-deletes a page. */
export function PageDelete({ publicId, version }: { publicId: string; version: number }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const remove = useMutation({
    mutationFn: () => api.admin.pages.delete({ publicId, version }),
    onSuccess: () => {
      toast.success("Page deleted")
      void queryClient.invalidateQueries({ queryKey: orpc.admin.pages.key() })
      void navigate({ to: "/pages" })
    },
    onError: (failure) => setError(toApiError(failure).message),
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
            <FocusModalTitle>Delete page</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody>
            <FocusModalDescription>
              This hides the page from the storefront. The record is kept and can be restored later.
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
