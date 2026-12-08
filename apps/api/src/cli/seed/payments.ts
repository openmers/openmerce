import {
  type Ctx,
  createPaymentMethod,
  getPaymentMethod,
  loadPaymentMethods,
  PAYMENT_HANDLERS,
  type Platform,
  setSecret,
} from "@openmers/core"
import { IYZICO_API_KEY, IYZICO_SECRET_KEY, registerIyzicoHandler } from "../../commerce/iyzico"
import { SEED } from "./constants"

export type IyzicoSecrets = { apiKey: string; secretKey: string }

export type SeededPayments = { bankMethodId: number }

/** Manual bank transfer for the seeded order, plus the sandbox card method when iyzico is wired. */
export async function ensurePaymentMethods(
  ctx: Ctx,
  secrets: IyzicoSecrets | null,
  log: (line: string) => void,
): Promise<SeededPayments> {
  if (!(await getPaymentMethod(ctx, SEED.bankMethodCode))) {
    await createPaymentMethod(ctx, {
      code: SEED.bankMethodCode,
      name: "Bank transfer",
      handlerCode: "bankTransfer",
      handlerArgs: {
        accountName: "OpenMERS Dev",
        iban: SEED.bankAccount,
        expiresInHours: 72,
      },
    })
    log(`created payment method ${SEED.bankMethodCode}`)
  }

  registerIyzicoHandler()
  if (!(await getPaymentMethod(ctx, SEED.iyzicoMethodCode)) && PAYMENT_HANDLERS.has("iyzico")) {
    await createPaymentMethod(ctx, {
      code: SEED.iyzicoMethodCode,
      name: "iyzico",
      handlerCode: "iyzico",
      handlerArgs: { mode: "sandbox" },
    })
    log(`created payment method ${SEED.iyzicoMethodCode} (sandbox)`)
  }

  if (secrets) await writeSecrets(ctx.platform, secrets, ctx.now)
  const methods = await loadPaymentMethods(ctx.platform)
  const bank = methods.find((method) => method.code === SEED.bankMethodCode)
  if (!bank) throw new Error("seeded bank transfer method missing")
  return { bankMethodId: bank.id }
}

/** Provider keys live only in the vault; the caller never logs or returns them. */
async function writeSecrets(
  platform: Platform,
  secrets: IyzicoSecrets,
  now: number,
): Promise<void> {
  if (!platform.secrets.kek) throw new Error("OPENMERS_KEK is required to store sandbox keys")
  const actor = { type: "system" as const }
  await setSecret(platform, IYZICO_API_KEY, secrets.apiKey, now, actor)
  await setSecret(platform, IYZICO_SECRET_KEY, secrets.secretKey, now, actor)
}
