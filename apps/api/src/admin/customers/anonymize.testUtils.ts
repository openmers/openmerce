import { createAdminUser } from "@openmers/test-utils"
import { afterEach } from "vitest"
import { admin, commerceHarness, type Harness, NOW } from "../../shop/checkout/testHarness"

let seq = 0
const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

export function count(h: Harness, sql: string, ...args: unknown[]): number {
  return h.one<number>(sql, ...args)
}

export function customerId(h: Harness, email: string): number {
  return h.one<number>("SELECT id FROM customers WHERE email_normalized = ?", email)
}

/** Marks every order of the customer terminal so the erasure preconditions pass. */
export function closeOrders(h: Harness, id: number): void {
  h.run("UPDATE orders SET state = 'completed' WHERE customer_id = ?", id)
}

/** The owner session plus, when permissions are given, a second restricted admin's credentials. */
export async function withAdmin(permissions?: string[]) {
  const h = await commerceHarness(closers)
  const owner = await admin(h)
  let restricted: { email: string; password: string } | null = null
  if (permissions) {
    const email = `anonymize-${++seq}@example.com`
    const password = "scope-password-123"
    await createAdminUser(h.sqlite.write, {
      email,
      password,
      role: { code: `anonymize_scope_${seq}`, permissions },
      now: NOW,
    })
    restricted = { email, password }
  }
  return { h, owner, restricted }
}

/** Every personal-data row an erasure must remove, keyed exactly as the core deletes it. */
export function seedPii(h: Harness, id: number): number {
  const userId = h.one<number>("SELECT user_id FROM customers WHERE id = ?", id)
  const adminId = h.one<number>("SELECT id FROM admin_users LIMIT 1")
  const channelId = h.one<number>("SELECT id FROM channels WHERE code = 'main'")
  const variantId = h.one<number>("SELECT id FROM product_variants WHERE public_id = ?", h.variant)
  h.run(
    `UPDATE customers SET first_name = 'Alice', last_name = 'Smith', company_name = 'Acme',
       phone = '+15550001', custom_fields = '{"x":1}', metadata = '{"y":2}',
       private_metadata = '{"z":3}' WHERE id = ?`,
    id,
  )
  const addressId = h.run(
    `INSERT INTO addresses (public_id, customer_id, address_line1, city, country, created_at, updated_at)
     VALUES ('adr_anon', ?, 'One Way', 'Berlin', 'DE', ?, ?)`,
    id,
    NOW,
    NOW,
  )
  h.run(
    "UPDATE customers SET default_shipping_address_id = ?, default_billing_address_id = ? WHERE id = ?",
    addressId,
    addressId,
    id,
  )
  h.run(
    `INSERT INTO customer_payment_methods (public_id, customer_id, handler, provider_token, created_at, updated_at)
     VALUES ('cpm_anon', ?, 'manual', 'tok_secret', ?, ?)`,
    id,
    NOW,
    NOW,
  )
  h.run(
    `INSERT INTO customer_notes (public_id, customer_id, author_id, body, created_at, updated_at)
     VALUES ('cnt_anon', ?, ?, 'call me', ?, ?)`,
    id,
    adminId,
    NOW,
    NOW,
  )
  h.run("INSERT INTO customer_tags (customer_id, tag) VALUES (?, 'vip')", id)
  const groupId = h.run(
    `INSERT INTO customer_groups (public_id, name, kind, affects_commerce, created_at, updated_at)
     VALUES ('cgr_anon', 'Anon', 'manual', 1, ?, ?)`,
    NOW,
    NOW,
  )
  h.run(
    "INSERT INTO customer_group_members (group_id, customer_id, source, added_at) VALUES (?, ?, 'manual', ?)",
    groupId,
    id,
    NOW,
  )
  const cartId = h.run(
    `INSERT INTO carts (public_id, channel_id, customer_id, status, currency, expires_at, created_at, updated_at)
     VALUES ('crt_anon', ?, ?, 'active', 'USD', ?, ?, ?)`,
    channelId,
    id,
    NOW + 86_400_000,
    NOW,
    NOW,
  )
  h.run(
    `INSERT INTO cart_lines (cart_id, variant_id, quantity, line_key, created_at, updated_at)
     VALUES (?, ?, 1, '', ?, ?)`,
    cartId,
    variantId,
    NOW,
    NOW,
  )
  h.run(
    `INSERT INTO customer_consent_state (customer_id, channel, purpose, status, updated_at)
     VALUES (?, 'email', 'marketing', 'granted', ?)`,
    id,
    NOW,
  )
  h.run(
    `INSERT INTO consents (customer_id, channel, purpose, status, source, created_at)
     VALUES (?, 'email', 'marketing', 'granted', 'checkout', ?)`,
    id,
    NOW,
  )
  h.run(
    `INSERT INTO passkeys (user_id, name, public_key, credential_id, counter, device_type, backed_up, created_at)
     VALUES (?, 'key', 'pk', 'cred', 0, 'singleDevice', 0, ?)`,
    userId,
    NOW,
  )
  h.run("INSERT INTO two_factors (user_id, secret, backup_codes) VALUES (?, 's', '[]')", userId)
  h.run(
    `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, created_at)
     VALUES (?, 'prt_hash', ?, ?)`,
    userId,
    NOW + 1000,
    NOW,
  )
  h.run(
    `INSERT INTO auth_handoffs (user_id, token_hash, expires_at, created_at)
     VALUES (?, 'handoff_hash', ?, ?)`,
    userId,
    NOW + 1000,
    NOW,
  )
  h.run(
    `INSERT INTO auth_verifications (identifier, value, expires_at, created_at, updated_at)
     VALUES ('reset-password:x', ?, ?, ?, ?)`,
    String(userId),
    NOW + 1000,
    NOW,
    NOW,
  )
  return userId
}

export const ZERO_TABLES = [
  "addresses",
  "customer_payment_methods",
  "customer_notes",
  "customer_tags",
  "customer_group_members",
  "customer_consent_state",
  "sessions",
  "accounts",
  "passkeys",
  "two_factors",
  "password_reset_tokens",
  "auth_handoffs",
  "auth_verifications",
  "users",
]
