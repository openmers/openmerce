import { createFileRoute } from "@tanstack/react-router"
import { PostsPage } from "../../../features/blog/PostsPage"

export const Route = createFileRoute("/_app/blog/")({ component: PostsPage })
