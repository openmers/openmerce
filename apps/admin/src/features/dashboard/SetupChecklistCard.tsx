import { Container, Heading, Text } from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import { orpc } from "../../lib/api"
import { usePermissions } from "../../lib/permissions"

type SetupStepKey =
  | "payment_method"
  | "shipping_method"
  | "product"
  | "tax"
  | "price_list"
  | "domain"
  | "email"

type StepRoute =
  | "/settings/payments"
  | "/settings/shipping"
  | "/products"
  | "/settings/tax"
  | "/settings/prices"
  | "/settings/channels"
  | "/settings/notifications"

type StepLink = { label: string; to: StepRoute }

/** Pending-step copy and the settings screen that fixes it; keys without a route render as text. */
const STEPS: Record<SetupStepKey, StepLink> = {
  payment_method: { label: "Add a payment method", to: "/settings/payments" },
  shipping_method: { label: "Add a shipping method", to: "/settings/shipping" },
  product: { label: "Add a product", to: "/products" },
  tax: { label: "Set up tax", to: "/settings/tax" },
  price_list: { label: "Create a price list", to: "/settings/prices" },
  domain: { label: "Add a store domain", to: "/settings/channels" },
  email: { label: "Configure email", to: "/settings/notifications" },
}

function stepFor(key: string): StepLink | undefined {
  return key in STEPS ? STEPS[key as SetupStepKey] : undefined
}

/** `/home` top card: first-run steps still missing for the channel; renders nothing when none are. */
export function SetupChecklistCard() {
  const { can } = usePermissions()
  const allowed = can("settings:read")
  const query = useQuery({
    ...orpc.admin.onboarding.checklist.queryOptions(),
    enabled: allowed,
  })
  const pending = query.data?.pending ?? []
  if (!allowed || pending.length === 0) return null

  return (
    <Container className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Heading level="h2">Finish setting up your store</Heading>
        <Text size="small" className="text-muted-foreground">
          Complete these steps so customers can buy from this channel.
        </Text>
      </div>
      <ul className="flex flex-col gap-2">
        {pending.map((key) => {
          const step = stepFor(key)
          return (
            <li key={key}>
              {step ? (
                <Link to={step.to} className="txt-compact-small-plus hover:underline">
                  {step.label}
                </Link>
              ) : (
                <Text size="small">{key.replaceAll("_", " ")}</Text>
              )}
            </li>
          )
        })}
      </ul>
    </Container>
  )
}
