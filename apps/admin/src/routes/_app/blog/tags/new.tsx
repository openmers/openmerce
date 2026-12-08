import { createFileRoute } from "@tanstack/react-router"
import { TagCreate } from "../../../../features/blog/TagCreate"

export const Route = createFileRoute("/_app/blog/tags/new")({ component: TagCreate })
