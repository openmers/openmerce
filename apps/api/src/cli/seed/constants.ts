/**
 * Fixed identifiers that make the dev seed re-runnable: every lookup goes by one of these values, so
 * a second run finds what the first one created instead of inserting a duplicate.
 */
export const SEED = {
  channelPublicId: "chn_dev_seed",
  channelCode: "default",
  productPublicId: "prod_dev_seed",
  productSku: "SEED-1",
  productName: "Seed product",
  productSlug: "seed-product",
  shippingPublicId: "shm_dev_flat",
  shippingName: "Standard shipping",
  locationName: "Dev warehouse",
  priceListName: "Dev price list",
  bankMethodCode: "bank_transfer",
  iyzicoMethodCode: "iyzico",
  guestEmail: "dev-seed@openmers.test",
  adminEmail: "dev@openmers.test",
  adminName: "Dev Admin",
  requestId: "seed:dev",
  country: "DE",
  bankAccount: "DE89370400440532013000",
  productPrice: 2500,
  shippingPrice: 500,
  stock: 50,
} as const

export const ADMIN_PASSWORD_ENV = "OPENMERS_SEED_ADMIN_PASSWORD"
export const IYZICO_SEED_ENV = "OPENMERS_SEED_IYZICO"
export const IYZICO_API_KEY_ENV = "IYZICO_SANDBOX_API_KEY"
export const IYZICO_SECRET_KEY_ENV = "IYZICO_SANDBOX_SECRET_KEY"
