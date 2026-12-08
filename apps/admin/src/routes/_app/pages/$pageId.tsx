import { createFileRoute } from "@tanstack/react-router"
import { PageEdit } from "../../../features/pages/PageEdit"

export const Route = createFileRoute("/_app/pages/$pageId")({
  component: function PageRoute() {
    const { pageId } = Route.useParams()
    return <PageEdit publicId={pageId} />
  },
})
