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
  Hint,
  Input,
  Label,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { MENU_HANDLE_RE, MENU_MAX_TITLE_LENGTH } from "./menuTypes"

/** Creates an empty menu for the active channel, then opens its editor. */
export function CreateMenuDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (next: boolean) => void
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [handle, setHandle] = useState("")
  const [title, setTitle] = useState("")
  const [error, setError] = useState<string | null>(null)

  const create = useMutation({
    mutationFn: () =>
      api.admin.menus.set({ handle: handle.trim(), title: title.trim(), items: [] }),
    onSuccess: (result) => {
      toast.success("Menu created")
      void queryClient.invalidateQueries({ queryKey: orpc.admin.menus.key() })
      onOpenChange(false)
      setHandle("")
      setTitle("")
      void navigate({ to: "/settings/menus/$handle", params: { handle: result.handle } })
    },
    onError: (failure) => setError(toApiError(failure).message),
  })

  return (
    <FocusModal open={open} onOpenChange={onOpenChange}>
      {" "}
      <FocusModalContent>
        <FocusModalHeader>
          <FocusModalTitle>New menu</FocusModalTitle>
        </FocusModalHeader>
        <FocusModalBody>
          <FocusModalDescription>
            Menus belong to the active channel. The handle is permanent and used in links.
          </FocusModalDescription>
          <div className="mt-3 flex flex-col gap-3">
            {error ? <Alert variant="error">{error}</Alert> : null}
            <div className="flex flex-col gap-1">
              <Label htmlFor="menu-handle">Handle</Label>
              <Input
                id="menu-handle"
                value={handle}
                placeholder="main-navigation"
                onChange={(event) => setHandle(event.target.value)}
              />
              <Hint>Lowercase letters, digits and hyphens, up to 40 characters.</Hint>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="menu-title">Title</Label>
              <Input
                id="menu-title"
                value={title}
                placeholder="Main navigation"
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
          </div>
        </FocusModalBody>
        <FocusModalFooter>
          <FocusModalClose asChild>
            <Button type="button" variant="secondary" disabled={create.isPending}>
              Cancel
            </Button>
          </FocusModalClose>
          <Button
            type="button"
            isLoading={create.isPending}
            onClick={() => {
              setError(null)
              if (!MENU_HANDLE_RE.test(handle.trim())) {
                setError("Handle must be 1-40 lowercase letters, digits or hyphens.")
                return
              }
              if (title.trim() === "" || title.trim().length > MENU_MAX_TITLE_LENGTH) {
                setError("Title must be 1-200 characters.")
                return
              }
              create.mutate()
            }}
          >
            Create
          </Button>
        </FocusModalFooter>
      </FocusModalContent>
    </FocusModal>
  )
}
