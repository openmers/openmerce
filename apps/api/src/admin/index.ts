import { agentRouter } from "./agent"
import { acceptInvite } from "./auth/acceptInvite"
import { login } from "./auth/login"
import { logout } from "./auth/logout"
import { createSetup } from "./setup/create"
import { setupTaxCountries } from "./setup/taxCountries"

/** Admin router: same shape as the contract (`contract.admin`); migrated areas live in `rpc`. */
export const adminRouter = {
  setup: { create: createSetup, taxCountries: setupTaxCountries },
  auth: { login, logout, acceptInvite },
  agent: agentRouter,
}
