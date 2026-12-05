import type { Purge } from "../../platform"

/**
 * Content purge (`05-onbellek.md`): tagged purge first, then everything, then fail. Content writes are
 * rare, so stale content is never accepted silently; the request reports the failure instead.
 */
export class CachePurgeError extends Error {
  readonly code = "CACHE_PURGE_FAILED"

  constructor(
    readonly tags: readonly string[],
    options?: { cause?: unknown },
  ) {
    const count = tags.length === 0 ? "all content" : `${tags.length} tag(s)`
    super(`cache purge failed for ${count}, including the full purge`, options)
    this.name = "CachePurgeError"
  }
}

/**
 * Purges `tags`, and on failure purges the whole HTTP cache. An empty tag list already means "all":
 * the port maps it to a full purge, so the fallback is skipped.
 */
export async function purgeContent(purge: Purge, tags: readonly string[]): Promise<void> {
  const unique = [...new Set(tags)]
  const first = unique.length === 0 ? [] : unique
  try {
    await purge(first)
  } catch (tagFailure) {
    if (first.length === 0) throw new CachePurgeError(unique, { cause: tagFailure })
    try {
      await purge([])
    } catch (fullFailure) {
      throw new CachePurgeError(unique, { cause: fullFailure })
    }
  }
}
