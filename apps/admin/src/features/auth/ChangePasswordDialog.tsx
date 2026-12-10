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
  Input,
  Label,
  toast,
} from "@openmers/ui"
import { useMutation } from "@tanstack/react-query"
import type { FormEvent } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

const PASSWORD_LENGTH = "Use 8 to 128 characters for the new password."
const WRONG_CURRENT = "The current password is incorrect."

/** Changes the signed-in admin's own password; the API ends every other session of the admin. */
export function ChangePasswordDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const change = useMutation({
    mutationFn: async (input: { currentPassword: string; newPassword: string }) => {
      // Same limits as the API's `adminPasswordSchema`; checked here so the message is specific.
      if (input.newPassword.length < 8 || input.newPassword.length > 128) {
        throw new Error(PASSWORD_LENGTH)
      }
      try {
        await rpc.admin.auth.changePassword(input)
      } catch (error) {
        throw toApiError(error).code === "INVALID_INPUT" ? new Error(WRONG_CURRENT) : error
      }
    },
    onSuccess: () => {
      toast.success("Password changed; other sessions were signed out")
      onOpenChange(false)
    },
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    change.mutate({
      currentPassword: String(data.get("currentPassword") ?? ""),
      newPassword: String(data.get("newPassword") ?? ""),
    })
  }

  const error = change.error
    ? [PASSWORD_LENGTH, WRONG_CURRENT].includes(change.error.message)
      ? change.error.message
      : toApiError(change.error).message
    : undefined

  return (
    <FocusModal
      open={open}
      onOpenChange={(next) => {
        change.reset()
        onOpenChange(next)
      }}
    >
      <FocusModalContent>
        <form onSubmit={submit}>
          <FocusModalHeader>
            <FocusModalTitle>Change password</FocusModalTitle>
          </FocusModalHeader>
          <FocusModalBody className="flex flex-col gap-3">
            <FocusModalDescription>
              Your other sessions are signed out after the change.
            </FocusModalDescription>
            {error ? <Alert variant="error">{error}</Alert> : null}
            <div className="flex flex-col gap-1">
              <Label htmlFor="current-password">Current password</Label>
              <Input
                id="current-password"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                required
              />
            </div>
          </FocusModalBody>
          <FocusModalFooter>
            <FocusModalClose asChild>
              <Button type="button" variant="secondary" disabled={change.isPending}>
                Cancel
              </Button>
            </FocusModalClose>
            <Button type="submit" isLoading={change.isPending}>
              Change password
            </Button>
          </FocusModalFooter>
        </form>
      </FocusModalContent>
    </FocusModal>
  )
}
