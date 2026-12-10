import { createFileRoute } from "@tanstack/react-router"
import { AcceptInviteForm } from "../features/auth/AcceptInviteForm"

export const Route = createFileRoute("/invite")({ component: AcceptInviteForm })
