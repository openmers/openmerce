import {
  createFirstAdmin,
  pricesIncludeTaxDefault,
  seedTaxPreset,
  updateChannel,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { hashPassword } from "better-auth/crypto"
import { base } from "../../orpc/base"

/**
 * `admin.setup.create`: the setup gate only lets calls through before setup is done; the call that
 * loses the race gets `SETUP_DONE`. The password is hashed with Better Auth's hasher (login uses the
 * same verifier); core only ever sees the hash. With `store`, the default channel then gets the
 * chosen currency, language and timezone; the tax preset/`prices_include_tax` join the same write.
 */
export const createSetup = base.admin.setup.create.handler(async ({ input, context }) => {
  const result = await createFirstAdmin(
    context.platform,
    {
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      requestId: context.requestId,
    },
    context.now,
  )
  if (!result.ok) throw new ORPCError(result.code)
  const country = input.store?.country ?? ""
  const taxStatements = await seedTaxPreset(context.platform, country, context.now)
  const channel = context.snapshot.channels.find((c) => c.isDefault)
  if (input.store && channel) {
    const { currency, lang, timezone } = input.store
    await updateChannel(
      context.platform,
      channel.id,
      {
        defaultCurrency: currency,
        currencies: [currency],
        defaultLang: lang,
        langs: [lang],
        timezone,
        pricesIncludeTax: input.store.pricesIncludeTax ?? pricesIncludeTaxDefault(country),
      },
      context.now,
      undefined,
      taxStatements,
    )
    context.invalidateChannels()
  } else if (taxStatements.length > 0) {
    // No store step: still seed the fallback category so product creation works.
    await context.platform.atomic(taxStatements)
  }
  return { ok: true as const, adminId: result.adminId }
})
