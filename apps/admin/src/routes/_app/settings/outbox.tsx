import { createFileRoute } from "@tanstack/react-router"
import { OutboxPage } from "../../../features/outbox/OutboxPage"

export const Route = createFileRoute("/_app/settings/outbox")({ component: OutboxPage })
