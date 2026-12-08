import { createFileRoute } from "@tanstack/react-router"
import { PostEdit } from "../../../features/blog/PostEdit"

export const Route = createFileRoute("/_app/blog/$postId")({
  component: function PostRoute() {
    const { postId } = Route.useParams()
    return <PostEdit publicId={postId} />
  },
})
