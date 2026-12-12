import { Button, toast } from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

/** Copies the menu and its items under a new handle in the same channel and opens the copy. */
export function DuplicateMenuButton({ handle }: { handle: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const duplicate = useMutation({
    mutationFn: () => rpc.admin.menus.duplicate({ handle }),
    onSuccess: (result) => {
      toast.success("Menu copy created")
      void queryClient.invalidateQueries({ queryKey: rpc.admin.menus.key() })
      void navigate({ to: "/settings/menus/$handle", params: { handle: result.handle } })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })
  return (
    <Button
      type="button"
      size="small"
      variant="secondary"
      isLoading={duplicate.isPending}
      onClick={() => duplicate.mutate()}
    >
      Duplicate
    </Button>
  )
}
