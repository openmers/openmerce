import { enqueueStatement } from "../../outbox"
import { applyReturnState } from "./applyState"
import { loadReturn } from "./loadReturn"
import { type ReturnCtx, ReturnError } from "./types"

const REJECTION_REASON_MAX = 1000

/** Plain text only: tags are stripped, blank means no reason; the e-mail still escapes it. */
export function normalizeRejectionReason(value: string | null | undefined): string | null {
  const reason = (value ?? "").replace(/<[^>]*>/g, "").trim()
  if (reason.length > REJECTION_REASON_MAX) {
    throw new ReturnError("INVALID_INPUT", `reason is longer than ${REJECTION_REASON_MAX}`)
  }
  return reason || null
}

/** requested or approved → rejected; the guarded event lets a lost race emit nothing. */
export async function rejectReturn(
  ctx: ReturnCtx,
  input: { returnPublicId: string; reason?: string | null },
): Promise<void> {
  const rejectionReason = normalizeRejectionReason(input.reason)
  const ret = await loadReturn(ctx, input.returnPublicId)
  await applyReturnState(ctx, {
    ret,
    to: "rejected",
    rejectionReason,
    extra: (won) => [
      enqueueStatement(
        ctx.platform.db,
        {
          kind: "event",
          event: "return.rejected",
          payload: { order: ret.orderPublicId, return: ret.publicId },
        },
        ctx.now,
        won,
      ),
    ],
  })
}
