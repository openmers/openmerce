import { createFileRoute } from "@tanstack/react-router"
import { PaymentMethodCreate } from "../../../../features/payments/PaymentMethodCreate"

export const Route = createFileRoute("/_app/settings/payments/new")({
  component: PaymentMethodCreate,
})
