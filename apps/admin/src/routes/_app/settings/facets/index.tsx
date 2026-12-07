import { createFileRoute } from "@tanstack/react-router"
import { FacetsPage } from "../../../../features/facets/FacetsPage"

export const Route = createFileRoute("/_app/settings/facets/")({
  component: FacetsPage,
})
