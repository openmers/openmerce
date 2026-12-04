import { createFileRoute } from "@tanstack/react-router"
import { Dashboard } from "../../features/dashboard/Dashboard"

// `/` belongs to the chat host; the admin's own home screen lives at `/home`.
export const Route = createFileRoute("/_app/home")({ component: Dashboard })
