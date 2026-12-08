import { applyReturnState } from "./applyState"
import { loadReturn } from "./loadReturn"
import type { ReturnCtx } from "./types"

/** requested or approved → rejected. */
export async function rejectReturn(
  ctx: ReturnCtx,
  input: { returnPublicId: string },
): Promise<void> {
  const ret = await loadReturn(ctx, input.returnPublicId)
  await applyReturnState(ctx, { ret, to: "rejected" })
}
