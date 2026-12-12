import { enqueueStatement } from "../../outbox"
import { applyReturnState } from "./applyState"
import { loadReturn } from "./loadReturn"
import type { ReturnCtx } from "./types"

/** requested or approved → rejected; the guarded event lets a lost race emit nothing. */
export async function rejectReturn(
  ctx: ReturnCtx,
  input: { returnPublicId: string },
): Promise<void> {
  const ret = await loadReturn(ctx, input.returnPublicId)
  await applyReturnState(ctx, {
    ret,
    to: "rejected",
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
