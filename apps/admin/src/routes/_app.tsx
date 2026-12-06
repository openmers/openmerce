import { createFileRoute, redirect, retainSearchParams } from "@tanstack/react-router"
import { AppShell } from "../features/shell/AppShell"
import { stripAdminBase } from "../lib/basePath"
import { requireSession } from "../lib/session"

// Admin screens only render embedded in the host's Admin tab (`?embedded=1`); signed-out visits go to
// login, and a top-level visit opens the host with that screen in the Admin tab.
export const Route = createFileRoute("/_app")({
  validateSearch: (search: Record<string, unknown>): { embedded?: 1 } =>
    search.embedded === 1 || search.embedded === "1" ? { embedded: 1 } : {},
  search: { middlewares: [retainSearchParams(["embedded"])] },
  beforeLoad: async ({ context, location, search }) => {
    const session = await requireSession(context.queryClient, location.href)
    if (!search.embedded) {
      throw redirect({ to: "/", search: { tab: "admin", path: stripAdminBase(location.href) } })
    }
    return { session }
  },
  component: AppShell,
})
