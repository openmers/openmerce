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
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"

/**
 * Disable / re-enable one customer account. Only `active <-> disabled`; the button label follows the
 * current state and disappears for an anonymized (or merged) row. The API enforces `customers:write`,
 * the permission check only hides the action.
 */
export function CustomerStateAction({ id, state }: { id: string; state: string }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const disable = state === "active"

  const mutation = useMutation({
    mutationFn: () =>
      disable ? rpc.admin.customers.disable({ id }) : rpc.admin.customers.enable({ id }),
    onSuccess: () => {
      toast.success(disable ? "Customer disabled" : "Customer enabled")
      void queryClient.invalidateQueries({
        queryKey: rpc.admin.customers.get.key({ input: { id } }),
      })
      void queryClient.invalidateQueries({ queryKey: rpc.admin.customers.list.key() })
      setOpen(false)
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  if (state === "anonymized") return null
  if (!can("customers:write")) return null

  const label = disable ? "Disable account" : "Enable account"
  const confirm = disable ? "Disable" : "Enable"

  return (
    <>
      <Button
        type="button"
        size="small"
        variant={disable ? "danger" : "primary"}
        onClick={() => {
          setError(null)
          setOpen(true)
        }}
      >
        {label}
      </Button>
      <FocusModal open={open} onOpenChange={setOpen}>
        <FocusModalContent>
          <FocusModalHeader>
            <FocusModalTitle>{label}</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody>
            <FocusModalDescription>
              {disable
                ? "The customer can no longer sign in and is signed out everywhere. Orders and data are kept."
                : "The customer can sign in and shop again."}
            </FocusModalDescription>
            {error ? (
              <Alert variant="error" className="mt-3">
                {error}
              </Alert>
            ) : null}
          </FocusModalBody>
          <FocusModalFooter>
            <FocusModalClose asChild>
              <Button type="button" variant="secondary" disabled={mutation.isPending}>
                Cancel
              </Button>
            </FocusModalClose>
            <Button
              type="button"
              variant={disable ? "danger" : "primary"}
              isLoading={mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              {confirm}
            </Button>
          </FocusModalFooter>
        </FocusModalContent>
      </FocusModal>
    </>
  )
}
