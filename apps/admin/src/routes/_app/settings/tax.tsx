import { createFileRoute } from "@tanstack/react-router"
import { TaxPage } from "../../../features/tax/TaxPage"

export const Route = createFileRoute("/_app/settings/tax")({ component: TaxPage })
