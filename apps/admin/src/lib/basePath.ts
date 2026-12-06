/**
 * Vite `base` without the trailing slash: `/admin` in the self-host build, empty under Vitest.
 * Router URLs carry it; iframe and anchor URLs built from route paths must add it back.
 */
export const ADMIN_BASE = import.meta.env.BASE_URL.replace(/\/$/, "")

/** Removes the base from a history location so the host stores logical admin route paths. */
export function stripAdminBase(path: string): string {
  if (!ADMIN_BASE) return path
  if (path === ADMIN_BASE) return "/"
  if (path.startsWith(`${ADMIN_BASE}/`) || path.startsWith(`${ADMIN_BASE}?`)) {
    return path.slice(ADMIN_BASE.length) || "/"
  }
  return path
}

/** Absolute same-origin URL for a router path (iframe `src`, plain anchors). */
export function adminHref(path: string): string {
  return `${ADMIN_BASE}${path}`
}
