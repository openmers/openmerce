export type GithubPush = {
  ref: string
  after: string
  repository: string
  installation: number | null
}

/** Reads the few fields of a push event we use; returns null for anything malformed. */
export function parsePush(payload: unknown): GithubPush | null {
  if (typeof payload !== "object" || payload === null) return null
  const { ref, after, repository, installation } = payload as Record<string, unknown>
  const repo = (repository as { full_name?: unknown } | null | undefined)?.full_name
  const installId = (installation as { id?: unknown } | null | undefined)?.id
  if (typeof ref !== "string" || typeof after !== "string" || typeof repo !== "string") return null
  return {
    ref,
    after,
    repository: repo,
    installation: typeof installId === "number" ? installId : null,
  }
}
