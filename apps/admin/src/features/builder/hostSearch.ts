export const WORKSPACE_TABS = ["store", "admin", "code"] as const
export type WorkspaceTab = (typeof WORKSPACE_TABS)[number]

/** Host URL state: open workspace tab and the admin screen to load in the Admin tab. */
export type HostSearch = { tab?: WorkspaceTab; path?: string }

export const DEFAULT_ADMIN_PATH = "/home"

// The host's own routes are never loaded into the Admin tab (no host inside the host).
const isAdminPath = (value: unknown): value is string =>
  typeof value === "string" &&
  value.startsWith("/") &&
  !value.startsWith("//") &&
  !/^\/(s\/|[?#]|$)/.test(value)

export function parseHostSearch(search: Record<string, unknown>): HostSearch {
  const tab = WORKSPACE_TABS.find((item) => item === search.tab)
  return {
    ...(tab ? { tab } : {}),
    ...(isAdminPath(search.path) ? { path: search.path } : {}),
  }
}
