import { createFileRoute, Outlet } from "@tanstack/react-router"
import { parseHostSearch } from "../features/builder/hostSearch"
import { requireSession } from "../lib/session"

// The chat host is the admin's single entry (`/`, `/s/$sessionId`); signed-out visits go to login.
export const Route = createFileRoute("/_host")({
  validateSearch: parseHostSearch,
  beforeLoad: async ({ context, location }) => ({
    session: await requireSession(context.queryClient, location.href),
  }),
  component: Outlet,
})
