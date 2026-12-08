import type { Ctx, Platform } from "@openmers/core"
import { type DevAdminInput, ensureDevAdmin } from "./admin"
import { ensureCatalog } from "./catalog"
import { ensureChannel, ensureShippingMethod, ensureTax } from "./channel"
import { SEED } from "./constants"
import { ensureOrder } from "./order"
import { ensurePaymentMethods, type IyzicoSecrets } from "./payments"

export type SeedDevInput = {
  platform: Platform
  now?: number
  log?: (line: string) => void
  admin: DevAdminInput
  /** Sandbox provider keys; written to the vault, never logged or returned. */
  iyzicoSecrets?: IyzicoSecrets | null
}

/**
 * Idempotent local seed: default channel, SuperAdmin, catalog with stock/price, payment methods and
 * one paid + delivered guest order. Every step looks up its fixed id first, so re-runs add nothing.
 */
export async function seedDevRun(input: SeedDevInput): Promise<{ adminCreated: boolean }> {
  const { platform } = input
  const now = input.now ?? Date.now()
  const log = input.log ?? (() => {})

  const channel = await ensureChannel(platform, now, log)
  const admin = await ensureDevAdmin(platform, input.admin, now, log)
  const ctx: Ctx = {
    platform,
    api: "admin",
    channel,
    lang: channel.defaultLang,
    currency: channel.defaultCurrency,
    priceListIds: [],
    segment: "admin",
    actor: { type: "admin", id: admin.id, permissions: new Set() },
    now,
    requestId: SEED.requestId,
  }

  await ensureTax(platform, now)
  await ensureShippingMethod(ctx, log)
  const payments = await ensurePaymentMethods(ctx, input.iyzicoSecrets ?? null, log)
  const catalog = await ensureCatalog(ctx, log)
  await ensureOrder(ctx, catalog.variantPublicId, payments.bankMethodId, log)
  return { adminCreated: admin.created }
}
