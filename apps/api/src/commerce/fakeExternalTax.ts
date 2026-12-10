import type { ExternalTaxPort } from "@openmers/core"

/** Development aid: a flat-rate external tax service so the opt-in port can be tried against a live API. */
export function fakeExternalTaxPort(
  env: Record<string, string | undefined> = process.env,
): ExternalTaxPort | undefined {
  if (env.NODE_ENV !== "development") return undefined
  const rateBp = Number(env.OPENMERS_DEV_EXTERNAL_TAX_BP)
  if (!Number.isInteger(rateBp) || rateBp <= 0) return undefined
  return {
    async quote({ lines }) {
      return {
        ok: true,
        taxes: lines.map((l) => ({
          id: l.id,
          tax: Math.round((l.amount * rateBp) / 10_000),
          rateBp,
        })),
      }
    },
  }
}
