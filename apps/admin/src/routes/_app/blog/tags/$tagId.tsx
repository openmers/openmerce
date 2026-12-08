import { createFileRoute } from "@tanstack/react-router"
import { TagEdit } from "../../../../features/blog/TagEdit"

export const Route = createFileRoute("/_app/blog/tags/$tagId")({
  component: function TagRoute() {
    const { tagId } = Route.useParams()
    return <TagEdit publicId={tagId} />
  },
})
