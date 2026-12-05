import type { Purge } from "../../platform"
import { productTag } from "./tags"

/** A stock purge failure is not fatal: the short TTL is the safety net (`05-onbellek.md`). */
export type StockPurgeFailure = { tag: string; error: unknown }

export type PurgeStockOptions = {
  /** Defaults to `console.warn`; tests and the API pass a logger instead. */
  onFailure?: (failure: StockPurgeFailure) => void
}

function logFailure(failure: StockPurgeFailure): void {
  console.warn(`stock cache purge failed (best effort): ${failure.tag}`, failure.error)
}

/**
 * Best-effort stock purge: only the product tag, no full purge fallback. Callers run this only when
 * the bucket changed (`bucketChanged`), not on every quantity movement.
 *
 * Returns whether the purge reached the cache; the caller keeps going either way.
 */
export async function purgeStock(
  purge: Purge,
  productPublicId: string,
  options: PurgeStockOptions = {},
): Promise<boolean> {
  const tag = productTag(productPublicId)
  try {
    await purge([tag])
    return true
  } catch (error) {
    ;(options.onFailure ?? logFailure)({ tag, error })
    return false
  }
}
