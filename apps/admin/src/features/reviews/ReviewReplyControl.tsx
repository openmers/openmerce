import { Button, Text, Textarea, toast } from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"

export type ReviewReply = { body: string; repliedAt: number } | null

type Props = { reviewId: string; reply: ReviewReply }

/**
 * Inline store reply editor. Saving an empty body clears the reply; the API returns the updated
 * reply so the queue refetches instead of guessing locally.
 */
export function ReviewReplyControl({ reviewId, reply }: Props) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const current = reply?.body ?? ""
  const [draft, setDraft] = useState(current)

  const save = useMutation({
    mutationFn: (body: string) => rpc.admin.reviews.reply({ id: reviewId, body }),
    onSuccess: () => {
      toast.success("Reply saved")
      setOpen(false)
      void queryClient.invalidateQueries({ queryKey: rpc.admin.reviews.list.key() })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  const trimmed = draft.trim()
  const unchanged = trimmed === current.trim()

  return (
    <div className="flex flex-col gap-2">
      {reply ? (
        <Text size="small" className="text-muted-foreground">
          Store reply: {reply.body}
        </Text>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="small"
          variant="secondary"
          onClick={() => {
            setDraft(current)
            setOpen((value) => !value)
          }}
        >
          {reply ? "Edit reply" : "Reply"}
        </Button>
        {reply ? (
          <Button
            type="button"
            size="small"
            variant="danger"
            isLoading={save.isPending && save.variables === ""}
            disabled={save.isPending}
            onClick={() => save.mutate("")}
          >
            Remove reply
          </Button>
        ) : null}
      </div>
      {open ? (
        <div className="flex flex-col gap-2">
          <Textarea
            aria-label="Store reply"
            rows={3}
            placeholder="Write a public reply"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="flex justify-end">
            <Button
              type="button"
              size="small"
              isLoading={save.isPending && save.variables !== ""}
              disabled={save.isPending || unchanged}
              onClick={() => save.mutate(trimmed)}
            >
              Save reply
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
