import { createFileRoute } from "@tanstack/react-router"
import { PaymentMethodsPage } from "../../../../features/payments/PaymentMethodsPage"

export const Route = createFileRoute("/_app/settings/payments/")({
  component: PaymentMethodsPage,
})
