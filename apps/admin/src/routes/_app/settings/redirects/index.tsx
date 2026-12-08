import { createFileRoute } from "@tanstack/react-router"
import { RedirectsPage } from "../../../../features/redirects/RedirectsPage"

export const Route = createFileRoute("/_app/settings/redirects/")({
  component: RedirectsPage,
})
