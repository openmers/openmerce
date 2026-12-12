import {
  Button,
  Prompt,
  PromptAction,
  PromptCancel,
  PromptContent,
  PromptDescription,
  PromptFooter,
  PromptHeader,
  PromptTitle,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

const plural = (n: number) => `${n} product${n === 1 ? "" : "s"}`

/** Confirms and soft-deletes the selected products; failures are reported through `onError`. */
export function ProductBulkDelete({
  items,
  onDone,
  onError,
}: {
  items: { publicId: string; version: number }[]
  onDone: () => void
  onError: (message: string | null) => void
}) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const remove = useMutation({
    mutationFn: () => rpc.admin.products.deleteMany({ items }),
    onMutate: () => onError(null),
    onSuccess: (results) => {
      const failed = results.filter((result) => !result.ok)
      const deleted = results.length - failed.length
      if (deleted > 0) toast.success(`Deleted ${plural(deleted)}`)
      // Usually a version conflict (changed since the list loaded); the refetch below fixes it.
      if (failed.length > 0) onError(`${plural(failed.length)} could not be deleted. Try again.`)
      onDone()
      void queryClient.invalidateQueries({ queryKey: rpc.admin.products.list.key() })
    },
    onError: (error) => onError(toApiError(error).message),
  })

  return (
    <>
      <Button
        type="button"
        size="small"
        variant="danger"
        disabled={items.length === 0 || remove.isPending}
        onClick={() => setOpen(true)}
      >
        Delete{items.length > 0 ? ` (${items.length})` : ""}
      </Button>
      <Prompt variant="danger" open={open} onOpenChange={setOpen}>
        <PromptContent>
          <PromptHeader>
            <PromptTitle>Delete products</PromptTitle>
            <PromptDescription>
              Delete {plural(items.length)} and their variants? This cannot be undone here.
            </PromptDescription>
          </PromptHeader>
          <PromptFooter>
            <PromptCancel>Cancel</PromptCancel>
            <PromptAction onClick={() => remove.mutate()}>Delete</PromptAction>
          </PromptFooter>
        </PromptContent>
      </Prompt>
    </>
  )
}
