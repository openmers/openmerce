import { createFileRoute } from "@tanstack/react-router"
import { CollectionEdit } from "../../../features/collections/CollectionEdit"

export const Route = createFileRoute("/_app/collections/$collectionId")({
  component: function CollectionRoute() {
    const { collectionId } = Route.useParams()
    return <CollectionEdit publicId={collectionId} />
  },
})
