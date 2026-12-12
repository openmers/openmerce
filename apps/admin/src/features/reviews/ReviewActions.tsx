import { Button, toast } from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { type ReviewReply, ReviewReplyControl } from "./ReviewReplyControl"

/** Per-row approve/reject buttons and the store reply control. */
export function ReviewActions({
  review,
}: {
  review: { id: string; status: string; reply: ReviewReply }
}) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const moderate = useMutation({
    mutationFn: (status: "approved" | "rejected") =>
      rpc.admin.reviews.moderate({ id: review.id, status }),
    onSuccess: () => {
      toast.success("Review updated")
      void queryClient.invalidateQueries({ queryKey: rpc.admin.reviews.list.key() })
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  if (!can("reviews:moderate")) return null

  const busy = moderate.isPending ? moderate.variables : null
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        {review.status !== "approved" ? (
          <Button
            type="button"
            size="small"
            variant="secondary"
            isLoading={busy === "approved"}
            onClick={() => moderate.mutate("approved")}
          >
            Approve
          </Button>
        ) : null}
        {review.status !== "rejected" ? (
          <Button
            type="button"
            size="small"
            variant="danger"
            isLoading={busy === "rejected"}
            onClick={() => moderate.mutate("rejected")}
          >
            Reject
          </Button>
        ) : null}
      </div>
      <ReviewReplyControl reviewId={review.id} reply={review.reply} />
    </div>
  )
}
