import { adminsRouter } from "./admins"
import { agentRouter } from "./agent"
import { appsRouter } from "./apps"
import { auditRouter } from "./audit"
import { acceptInvite } from "./auth/acceptInvite"
import { login } from "./auth/login"
import { logout } from "./auth/logout"
import { channelsRouter } from "./channels"
import { collectionsRouter } from "./collections"
import { customersRouter } from "./customers"
import { documentsRouter } from "./documents"
import { facetsRouter } from "./facets"
import { fulfillmentsRouter } from "./fulfillments"
import { invitesRouter } from "./invites"
import { getMe } from "./me/get"
import { mediaRouter } from "./media"
import { menusRouter } from "./menus"
import { notificationsRouter } from "./notifications"
import { onboardingRouter } from "./onboarding"
import { ordersRouter } from "./orders"
import { outboxRouter } from "./outbox"
import { pagesRouter } from "./pages"
import { paymentMethodsRouter } from "./payment-methods"
import { paymentsRouter } from "./payments"
import { postTagsRouter } from "./post-tags"
import { postsRouter } from "./posts"
import { priceListsRouter } from "./price-lists"
import { pricesRouter } from "./prices"
import { productsRouter } from "./products"
import { promotionsRouter } from "./promotions"
import { redirectsRouter } from "./redirects"
import { reportsRouter } from "./reports"
import { returnsRouter } from "./returns"
import { rolesRouter } from "./roles"
import { createSetup } from "./setup/create"
import { setupTaxCountries } from "./setup/taxCountries"
import { shippingMethodsRouter } from "./shipping-methods"
import { stockRouter } from "./stock"
import { systemRouter } from "./system"
import { taxRouter } from "./tax"
import { themesRouter } from "./themes"

/** Admin router: same shape as the contract (`contract.admin`). */
export const adminRouter = {
  setup: { create: createSetup, taxCountries: setupTaxCountries },
  auth: { login, logout, acceptInvite },
  me: getMe,
  audit: auditRouter,
  channels: channelsRouter,
  documents: documentsRouter,
  invites: invitesRouter,
  roles: rolesRouter,
  admins: adminsRouter,
  products: productsRouter,
  facets: facetsRouter,
  fulfillments: fulfillmentsRouter,
  collections: collectionsRouter,
  customers: customersRouter,
  pages: pagesRouter,
  posts: postsRouter,
  postTags: postTagsRouter,
  promotions: promotionsRouter,
  redirects: redirectsRouter,
  reports: reportsRouter,
  returns: returnsRouter,
  shippingMethods: shippingMethodsRouter,
  priceLists: priceListsRouter,
  prices: pricesRouter,
  stock: stockRouter,
  system: systemRouter,
  tax: taxRouter,
  themes: themesRouter,
  orders: ordersRouter,
  payments: paymentsRouter,
  paymentMethods: paymentMethodsRouter,
  outbox: outboxRouter,
  media: mediaRouter,
  menus: menusRouter,
  notifications: notificationsRouter,
  onboarding: onboardingRouter,
  agent: agentRouter,
  apps: appsRouter,
}
