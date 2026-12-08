import { createFileRoute } from "@tanstack/react-router"
import { PageCreate } from "../../../features/pages/PageCreate"

export const Route = createFileRoute("/_app/pages/new")({ component: PageCreate })
