import { applyReturnState } from "./applyState"
import { loadReturn } from "./loadReturn"
import type { ReturnCtx } from "./types"

/** requested → approved. */
export async function approveReturn(
  ctx: ReturnCtx,
  input: { returnPublicId: string },
): Promise<void> {
  const ret = await loadReturn(ctx, input.returnPublicId)
  await applyReturnState(ctx, { ret, to: "approved", expectShipment: true })
}
