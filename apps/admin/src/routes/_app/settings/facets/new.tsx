import { createFileRoute } from "@tanstack/react-router"
import { FacetCreate } from "../../../../features/facets/FacetCreate"

export const Route = createFileRoute("/_app/settings/facets/new")({
  component: FacetCreate,
})
