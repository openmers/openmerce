import { createFileRoute } from "@tanstack/react-router"
import { FacetEdit } from "../../../../features/facets/FacetEdit"

export const Route = createFileRoute("/_app/settings/facets/$facetCode")({
  component: function FacetRoute() {
    const { facetCode } = Route.useParams()
    return <FacetEdit code={facetCode} />
  },
})
