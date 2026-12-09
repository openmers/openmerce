// Allowed feature-to-feature imports, enforced by scripts/check-feature-deps.mjs (`pnpm check:deps`).
// A feature may import only the features listed here. Adding an edge is a design decision: keep it rare.
export const featureDependencies: Record<string, readonly string[]> = {
  agent: ["ids"],
  apps: ["audit", "auth", "ids", "outbox", "secrets"],
  audit: ["ids"],
  auth: ["audit", "customers", "ids", "settings"],
  blog: ["audit", "cache", "catalog", "ids"],
  cache: [],
  cart: ["ids", "media", "pricing", "promotions", "shipping", "tax"],
  catalog: ["audit", "auth", "ids", "outbox"],
  catalogIndex: ["cache", "media", "outbox", "stock"],
  channels: ["ids", "themes"],
  collections: ["audit", "cache", "catalog", "ids", "outbox"],
  checkout: ["apps", "audit", "cart", "ids", "orders", "outbox", "payments", "promotions", "stock"],
  companies: [],
  customers: ["audit", "ids"],
  entitlements: [],
  facets: ["audit", "cache", "catalog", "outbox"],
  fulfillment: ["audit", "auth", "customers", "ids", "orders", "outbox", "settings", "stock"],
  idempotency: [],
  ids: [],
  media: ["ids"],
  notify: ["audit", "auth", "ids", "outbox"],
  orders: ["audit", "auth", "customers", "ids", "outbox", "payments", "stock"],
  outbox: ["ids"],
  pages: ["audit", "cache", "catalog", "ids"],
  payments: ["audit", "checkout", "customers", "ids", "orders", "outbox", "tax"],
  pricing: ["audit", "catalog", "ids"],
  promotions: ["audit", "channels", "ids", "outbox", "pricing", "tax"],
  quotes: [],
  reports: ["audit", "notify", "outbox", "tax"],
  scheduled: [],
  secrets: ["audit"],
  seo: ["audit", "cache"],
  settings: ["audit"],
  shipping: ["audit", "channels", "ids", "outbox", "tax"],
  stock: ["audit", "catalog", "ids"],
  tax: ["channels", "ids"],
  themes: ["audit", "ids"],
}

// shortcut: checkout, orders and payments import each other today (settlement, refunds, webhooks);
// break these cycles by moving the shared pieces into one feature before adding any new cycle.
export const allowedCycles: readonly (readonly string[])[] = [
  ["orders", "payments", "orders"],
  ["checkout", "payments", "checkout"],
  ["checkout", "orders", "payments", "checkout"],
]
