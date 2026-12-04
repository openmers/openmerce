/** Calls the real procedure at `path` with the user's own context (permissions apply). */
export type Invoke = (path: readonly string[], input: unknown) => Promise<unknown>
