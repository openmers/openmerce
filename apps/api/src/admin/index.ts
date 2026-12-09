import { agentRouter } from "./agent"
import { appsRouter } from "./apps"
import { acceptInvite } from "./auth/acceptInvite"
import { login } from "./auth/login"
import { logout } from "./auth/logout"
import { documentsRouter } from "./documents"
import { fulfillmentsRouter } from "./fulfillments"
import { getMe } from "./me/get"
import { onboardingRouter } from "./onboarding"
import { ordersRouter } from "./orders"
import { paymentsRouter } from "./payments"
import { priceListsRouter } from "./price-lists"
import { pricesRouter } from "./prices"
import { productsRouter } from "./products"
import { reportsRouter } from "./reports"
import { returnsRouter } from "./returns"
import { createSetup } from "./setup/create"
import { setupTaxCountries } from "./setup/taxCountries"
import { stockRouter } from "./stock"
import { taxRouter } from "./tax"
import { themesRouter } from "./themes"

/** Admin router: same shape as the contract (`contract.admin`). */
export const adminRouter = {
  setup: { create: createSetup, taxCountries: setupTaxCountries },
  auth: { login, logout, acceptInvite },
  me: getMe,
  documents: documentsRouter,
  products: productsRouter,
  fulfillments: fulfillmentsRouter,
  reports: reportsRouter,
  returns: returnsRouter,
  priceLists: priceListsRouter,
  prices: pricesRouter,
  stock: stockRouter,
  tax: taxRouter,
  themes: themesRouter,
  orders: ordersRouter,
  payments: paymentsRouter,
  onboarding: onboardingRouter,
  agent: agentRouter,
  apps: appsRouter,
}
