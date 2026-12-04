import { createFileRoute } from "@tanstack/react-router"
import { HostShell } from "../../features/builder/HostShell"

export const Route = createFileRoute("/_host/")({ component: HostShell })
