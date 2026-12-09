import { sql } from "drizzle-orm"
import type { Platform } from "../../../platform"
import { pendingSteps, type SetupStep, type SetupStepKey } from "../steps"

export type SetupChecklistInput = {
  /** Internal id of the request channel. */
  channelId: number
  /** Whether the API has an e-mail provider (notification config is injected, not a DB row). */
  emailConfigured: boolean
}

export type SetupChecklist = { steps: SetupStep[]; pending: SetupStepKey[] }

/** One row of 0/1 existence probes; no table is scanned in full. */
type ChecklistRow = {
  payment_method: number
  shipping_method: number
  product: number
  tax: number
  price_list: number
  domain: number
}

// Each step is an indexed EXISTS probe for the request channel. Tax is global (rates belong to zones,
// not channels), so a channel-zone rate or any seeded preset row (tax category) counts.
function checklistQuery(channelId: number) {
  return sql<ChecklistRow>`SELECT
    EXISTS (SELECT 1 FROM payment_methods pm
      WHERE pm.enabled = 1
        AND EXISTS (SELECT 1 FROM payment_method_channels pmc
          WHERE pmc.payment_method_id = pm.id AND pmc.channel_id = ${channelId})) AS payment_method,
    EXISTS (SELECT 1 FROM shipping_methods sm
      WHERE EXISTS (SELECT 1 FROM shipping_method_channels smc
        WHERE smc.shipping_method_id = sm.id AND smc.channel_id = ${channelId})) AS shipping_method,
    EXISTS (SELECT 1 FROM products pu
      WHERE pu.status = 'active' AND pu.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM product_channels pc
          WHERE pc.product_id = pu.id AND pc.channel_id = ${channelId})) AS product,
    (EXISTS (SELECT 1 FROM tax_rates tr
        WHERE tr.zone_id = (SELECT ch.default_tax_zone_id FROM channels ch WHERE ch.id = ${channelId}))
      OR EXISTS (SELECT 1 FROM tax_categories tc)) AS tax,
    EXISTS (SELECT 1 FROM channels ch
      WHERE ch.id = ${channelId} AND ch.default_price_list_id IS NOT NULL) AS price_list,
    EXISTS (SELECT 1 FROM channel_domains cd
      WHERE cd.channel_id = ${channelId}
        AND cd.domain NOT IN ('localhost', '127.0.0.1')
        AND cd.domain NOT LIKE '%.localhost') AS domain`
}

/** Setup checklist for one channel: which first-run steps are done and which are still pending. */
export async function readSetupChecklist(
  p: Pick<Platform, "db">,
  input: SetupChecklistInput,
): Promise<SetupChecklist> {
  const row = await p.db.get<ChecklistRow>(checklistQuery(input.channelId))
  const done = (value: number | undefined) => Number(value ?? 0) === 1
  const steps: SetupStep[] = [
    { key: "payment_method", done: done(row?.payment_method) },
    { key: "shipping_method", done: done(row?.shipping_method) },
    { key: "product", done: done(row?.product) },
    { key: "tax", done: done(row?.tax) },
    { key: "price_list", done: done(row?.price_list) },
    { key: "domain", done: done(row?.domain) },
    { key: "email", done: input.emailConfigured },
  ]
  return { steps, pending: pendingSteps(steps) }
}
