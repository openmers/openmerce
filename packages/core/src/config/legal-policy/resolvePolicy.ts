import {
  getSettings,
  registerSetting,
  resolveSetting,
  type ScopeRef,
} from "../../features/settings"
import type { Db } from "../../platform"
import { policyTr } from "./policy-tr"
import { type LegalPolicy, legalPolicySchema } from "./schema"

export const LEGAL_POLICY_KEY = "legal_policy"

// Registered once at import time; `policy-tr` is the code default (07-yapilandirma §6 chain).
registerSetting(LEGAL_POLICY_KEY, {
  schema: legalPolicySchema,
  default: policyTr,
  scopes: ["global", "channel"],
})

/**
 * Channel → global → `policy-tr`, through the shared settings mechanism. A stored value that no
 * longer matches the schema falls back to the code default instead of breaking checkout/returns.
 */
export async function resolvePolicy(db: Db, channelId: number | null): Promise<LegalPolicy> {
  const scopes: ScopeRef[] = [{ scope: "global", scopeId: 0 }]
  if (channelId !== null) scopes.push({ scope: "channel", scopeId: channelId })
  const rows = await getSettings(db, scopes)
  const parsed = legalPolicySchema.safeParse(resolveSetting(LEGAL_POLICY_KEY, rows, channelId))
  return parsed.success ? parsed.data : policyTr
}
