import { createFileRoute } from "@tanstack/react-router"
import { PostCreate } from "../../../features/blog/PostCreate"

export const Route = createFileRoute("/_app/blog/new")({ component: PostCreate })
