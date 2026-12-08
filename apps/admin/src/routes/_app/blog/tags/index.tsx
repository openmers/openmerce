import { createFileRoute } from "@tanstack/react-router"
import { PostTagsPage } from "../../../../features/blog/PostTagsPage"

export const Route = createFileRoute("/_app/blog/tags/")({ component: PostTagsPage })
