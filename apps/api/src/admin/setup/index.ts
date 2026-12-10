import { contract } from "@openmers/contract"
import {
  createFirstAdmin,
  pricesIncludeTaxDefault,
  seedTaxPreset,
  taxPresetCountries,
  updateChannel,
} from "@openmers/core"
import { ORPCError } from "@orpc/server"
import { hashPassword } from "better-auth/crypto"
import { Hono } from "hono"
import { fromContract, guardOf } from "../../rpc/adminRoute"
import type { RpcEnv } from "../../rpc/context"

const create = fromContract(contract.admin.setup.create)
const taxCountries = guardOf(contract.admin.setup.taxCountries)

/**
 * First-run setup (`/rpc/admin/setup/*`, public; the setup gate closes both after setup).
 * `create`: the call that loses the race gets `SETUP_DONE`. The password is hashed with Better Auth's
 * hasher (login uses the same verifier); core only ever sees the hash. With `store`, the default
 * channel then gets the chosen currency, language and timezone; the tax preset joins the same write.
 */
export const setupRoutes = new Hono<RpcEnv>()
  .post("/create", create.guard, create.input, async (c) => {
    const input = c.req.valid("json")
    const context = c.var.rpc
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
    const channel = context.snapshot.channels.find((ch) => ch.isDefault)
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
    return c.json({ ok: true as const, adminId: result.adminId }, 200)
  })
  .post("/taxCountries", taxCountries, (c) => c.json({ taxCountries: taxPresetCountries() }, 200))
