import { shopAccount } from "./account"
import { shopBackInStock } from "./backInStock"
import { shopCart } from "./cart"
import { shopCatalog } from "./catalog"
import { shopCheckout } from "./checkout"
import { shopDownloads } from "./downloads"
import { shopHealth } from "./health"
import { shopOrders } from "./orders"
import { shopReorder } from "./reorder"
import { shopReturns } from "./returns"
import { shopReviews } from "./reviews"
import { shopUploads } from "./uploads"
import { shopWishlist } from "./wishlist"

/** Shop API contract; one file per resource (`shop/<resource>.ts`). */
export const shop = {
  health: shopHealth,
  account: shopAccount,
  catalog: shopCatalog,
  cart: shopCart,
  checkout: shopCheckout,
  orders: shopOrders,
  reorder: shopReorder,
  downloads: shopDownloads,
  returns: shopReturns,
  uploads: shopUploads,
  reviews: shopReviews,
  wishlist: shopWishlist,
  backInStock: shopBackInStock,
}

export {
  customerEmailSchema,
  customerPasswordSchema,
  shopAccount,
  shopAddressInput,
  shopAddressOutput,
} from "./account"
export { shopBackInStock } from "./backInStock"
export {
  shopBlog,
  shopPost,
  shopPostListItem,
  shopPostPage,
  shopPostTag,
  shopPostTagDetail,
} from "./blog"
export { shopCart, shopCartView } from "./cart"
export {
  type ShopMenuItem,
  shopCatalog,
  shopCatalogCard,
  shopCatalogPage,
  shopCollection,
  shopImage,
  shopMenu,
  shopPage,
} from "./catalog"
export { shopCheckout, TERMS_CONSENT } from "./checkout"
export { downloadSchema, shopDownloads } from "./downloads"
export { shopHealth, shopHealthOutput } from "./health"
export {
  orderRefSchema,
  orderSummarySchema,
  orderViewSchema,
  shopOrders,
} from "./orders"
export { shopReorder } from "./reorder"
export { shopReturns } from "./returns"
export {
  productRatingSummarySchema,
  ratingSummarySchema,
  shopReviewSchema,
  shopReviews,
} from "./reviews"
export { shopUploads, uploadResultSchema, uploadTicketSchema } from "./uploads"
export { shopWishlist, shopWishlistItem } from "./wishlist"
