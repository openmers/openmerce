import { adminAdmins, adminApiKeys, adminRoles } from "./access"
import { adminAgent } from "./agent"
import { adminApps } from "./apps"
import { adminAudit } from "./audit"
import { adminAuth, adminMe, adminSetupCreate, adminSetupTaxCountries } from "./auth"
import { adminBackInStock } from "./backInStock"
import { adminCarts } from "./carts"
import { adminChannels } from "./channels"
import { adminCollections } from "./collections"
import { adminCustomers } from "./customers"
import { adminDocuments } from "./documents"
import { adminFacets } from "./facets"
import { adminFulfillments } from "./fulfillments"
import { adminInvites } from "./invites"
import { adminMedia } from "./media"
import { adminMenus } from "./menus"
import { adminNotifications } from "./notifications"
import { adminOnboarding } from "./onboarding"
import { adminOrders, adminPayments } from "./orders"
import { adminOutbox } from "./outbox"
import { adminPages } from "./pages"
import { adminPaymentMethods } from "./paymentMethods"
import { adminPosts } from "./posts"
import { adminPostTags } from "./postTags"
import { adminPriceLists, adminPrices } from "./pricing"
import { adminProducts } from "./products"
import { adminPromotions } from "./promotions"
import { adminRedirects } from "./redirects"
import { adminReports } from "./reports"
import { adminReturns } from "./returns"
import { adminReviews } from "./reviews"
import { adminShippingMethods } from "./shippingMethods"
import { adminStock } from "./stock"
import { adminSystem } from "./system"
import { adminTax } from "./tax"
import { adminThemes } from "./themes"
import { adminWishlist } from "./wishlist"
export const admin = {
  setup: { create: adminSetupCreate, taxCountries: adminSetupTaxCountries },
  auth: adminAuth,
  me: adminMe,
  audit: adminAudit,
  carts: adminCarts,
  channels: adminChannels,
  invites: adminInvites,
  apiKeys: adminApiKeys,
  roles: adminRoles,
  admins: adminAdmins,
  products: adminProducts,
  facets: adminFacets,
  fulfillments: adminFulfillments,
  collections: adminCollections,
  customers: adminCustomers,
  pages: adminPages,
  posts: adminPosts,
  postTags: adminPostTags,
  promotions: adminPromotions,
  redirects: adminRedirects,
  reports: adminReports,
  returns: adminReturns,
  shippingMethods: adminShippingMethods,
  priceLists: adminPriceLists,
  prices: adminPrices,
  stock: adminStock,
  system: adminSystem,
  tax: adminTax,
  themes: adminThemes,
  documents: adminDocuments,
  orders: adminOrders,
  payments: adminPayments,
  paymentMethods: adminPaymentMethods,
  outbox: adminOutbox,
  media: adminMedia,
  menus: adminMenus,
  notifications: adminNotifications,
  onboarding: adminOnboarding,
  agent: adminAgent,
  apps: adminApps,
  reviews: adminReviews,
  wishlist: adminWishlist,
  backInStock: adminBackInStock,
}
export {
  adminAdmins,
  adminRoles,
  roleAssignmentInputSchema,
  roleCreateInputSchema,
  roleUpdateInputSchema,
} from "./access"
export { adminAgent, adminAgentApprove, agentEventSchema } from "./agent"
export {
  adminApps,
  adminAppsInstallPrivate,
  adminAppsList,
  adminAppsResumeWebhooks,
  adminAppsSessionToken,
  adminAppsUninstall,
} from "./apps"
export { adminAudit, adminAuditList } from "./audit"
export {
  adminAuthAcceptInvite,
  adminAuthChangePassword,
  adminAuthLogin,
  adminAuthLogout,
  adminAuthRequestPasswordReset,
  adminAuthResetPassword,
  adminEmailSchema,
  adminMe,
  adminPasswordSchema,
  adminSetupCreate,
  adminSetupTaxCountries,
} from "./auth"
export * from "./backInStock"
export {
  adminChannelDomainsAdd,
  adminChannelDomainsRemove,
  adminChannelDomainsSetPrimary,
  adminChannels,
  adminChannelsGet,
  adminChannelsList,
  adminChannelsUpdate,
  channelUpdateInputSchema,
} from "./channels"
export {
  adminCollections,
  adminCollectionsAddProducts,
  adminCollectionsCreate,
  adminCollectionsDelete,
  adminCollectionsGet,
  adminCollectionsList,
  adminCollectionsMove,
  adminCollectionsRemoveProducts,
  adminCollectionsSetChannels,
  adminCollectionsSetProducts,
  adminCollectionsUpdate,
  collectionCreateInputSchema,
  collectionMoveInputSchema,
  collectionSetChannelsInputSchema,
  collectionSetProductsInputSchema,
  collectionUpdateInputSchema,
} from "./collections"
export * from "./customerMerge"
export * from "./customers"
export * from "./documents"
export {
  adminFacets,
  adminFacetsCreate,
  adminFacetsDelete,
  adminFacetsGet,
  adminFacetsList,
  adminFacetsSetChannels,
  adminFacetsUpdate,
  adminFacetValuesCreate,
  adminFacetValuesDelete,
  adminFacetValuesSetChannels,
  adminFacetValuesUpdate,
  facetCreateInputSchema,
  facetSetChannelsInputSchema,
  facetUpdateInputSchema,
  facetValueCreateInputSchema,
  facetValueSetChannelsInputSchema,
  facetValueUpdateInputSchema,
} from "./facets"
export { adminInvites } from "./invites"
export * from "./media"
export * from "./menus"
export * from "./notifications"
export * from "./onboarding"
export * from "./orders"
export { adminOutbox, adminOutboxListDead, adminOutboxRequeue } from "./outbox"
export * from "./pages"
export {
  adminPaymentMethods,
  adminPaymentMethodsCreate,
  adminPaymentMethodsDelete,
  adminPaymentMethodsGet,
  adminPaymentMethodsList,
  adminPaymentMethodsSetChannels,
  adminPaymentMethodsUpdate,
  paymentMethodCreateInputSchema,
  paymentMethodSetChannelsInputSchema,
  paymentMethodUpdateInputSchema,
} from "./paymentMethods"
export * from "./posts"
export * from "./postTags"
export {
  adminPriceLists,
  adminPriceListsCreate,
  adminPriceListsDelete,
  adminPriceListsDuplicate,
  adminPriceListsList,
  adminPriceListsUpdate,
  adminPrices,
  adminPricesGet,
  adminPricesNoPrice,
  adminPricesSet,
} from "./pricing"
export {
  adminProducts,
  adminProductsCreate,
  adminProductsCreateMany,
  adminProductsDelete,
  adminProductsDeleteMany,
  adminProductsGet,
  adminProductsImportCsv,
  adminProductsList,
  adminProductsUpdate,
  adminProductsUpsertMany,
  adminVariantsCreate,
  adminVariantsRemove,
  adminVariantsUpdate,
  PRODUCT_IMPORT_MAX_CSV_CHARS,
  productCreateInputSchema,
  productImportResultSchema,
  productImportRowSchema,
  productStatusSchema,
  productUpdateInputSchema,
} from "./products"
export {
  adminPromotions,
  adminPromotionsCreate,
  adminPromotionsDelete,
  adminPromotionsGet,
  adminPromotionsList,
  adminPromotionsSetChannels,
  adminPromotionsUpdate,
  promotionCreateInputSchema,
  promotionSetChannelsInputSchema,
  promotionUpdateInputSchema,
} from "./promotions"
export * from "./redirects"
export * from "./returns"
export * from "./reviews"
export {
  adminShippingMethods,
  adminShippingMethodsCreate,
  adminShippingMethodsDelete,
  adminShippingMethodsGet,
  adminShippingMethodsList,
  adminShippingMethodsSetChannels,
  adminShippingMethodsUpdate,
  shippingMethodCreateInputSchema,
  shippingMethodSetChannelsInputSchema,
  shippingMethodUpdateInputSchema,
} from "./shippingMethods"
export * from "./stock"
export { adminSystem, adminSystemStatus } from "./system"
export * from "./tax"
export * from "./themes"
export * from "./wishlist"
