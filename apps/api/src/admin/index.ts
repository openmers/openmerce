import { agentRouter } from "./agent"
import { appsRouter } from "./apps"
import { acceptInvite } from "./auth/acceptInvite"
import { login } from "./auth/login"
import { logout } from "./auth/logout"
import { getMe } from "./me/get"
import { onboardingRouter } from "./onboarding"
import { productsRouter } from "./products"
import { createSetup } from "./setup/create"
import { setupTaxCountries } from "./setup/taxCountries"
import { themesRouter } from "./themes"

/** Admin router: same shape as the contract (`contract.admin`); migrated areas live in `rpc`. */
export const adminRouter = {
  setup: { create: createSetup, taxCountries: setupTaxCountries },
  auth: { login, logout, acceptInvite },
  me: getMe,
  products: productsRouter,
  themes: themesRouter,
  onboarding: onboardingRouter,
  agent: agentRouter,
  apps: appsRouter,
}
