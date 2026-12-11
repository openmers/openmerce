import { seedProducts } from "@openmers/test-utils"
import {
  insertCustomer,
  insertOrder,
  NOW,
  type Setup,
  setup,
} from "../../customers/merge/__testing__/seed"
import { setReviewsEnabled } from "../settings"

export { NOW }

/** Channel, one live product and the reviews app turned on. */
export async function reviewSetup(opts: { enabled?: boolean } = {}) {
  const s = await setup()
  seedProducts(s.conn, { channelId: s.channelId, count: 2 })
  const [product, other] = s.conn
    .prepare("SELECT id, public_id AS publicId FROM products ORDER BY id")
    .all() as [{ id: number; publicId: string }, { id: number; publicId: string }]
  if (opts.enabled !== false) await setReviewsEnabled(s.platform, true, NOW, { type: "system" })
  const customer = () => insertCustomer(s.conn, { channelIds: [s.channelId] })
  return { ...s, product, other, customer }
}

let orderSeq = 0

/** A delivered order of `customerId` holding the product's first variant. */
export function deliveredOrder(s: Setup, customerId: number, productId: number): number {
  const n = ++orderSeq + 900
  insertOrder(s, s.channelId, customerId, n)
  s.conn
    .prepare("UPDATE orders SET fulfillment_status = 'delivered' WHERE public_id = ?")
    .run(`ord_merge${n}`)
  const variantId = s.conn
    .prepare("SELECT id FROM product_variants WHERE product_id = ? ORDER BY id")
    .pluck()
    .get(productId) as number
  return Number(
    s.conn
      .prepare(
        `INSERT INTO order_lines (public_id, order_id, variant_id, name, sku, unit_price_net,
           unit_price_gross, base_unit_price, quantity, stock_units)
         SELECT ?, id, ?, 'Item', 'SKU', 1000, 1000, 1000, 1, 1 FROM orders WHERE public_id = ?`,
      )
      .run(`itm_rev${n}`, variantId, `ord_merge${n}`).lastInsertRowid,
  )
}
