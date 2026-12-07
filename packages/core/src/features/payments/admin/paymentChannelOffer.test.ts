import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { bankTransfer } from "../handlers/bankTransfer"
import { loadPaymentMethods } from "../queries/loadPaymentMethods"
import { createPaymentRegistry } from "../registry/paymentMethods"
import { paymentMethodHarness } from "./__testing__/harness"
import { createPaymentMethod } from "./createPaymentMethod"
import { setPaymentMethodChannels } from "./setPaymentMethodChannels"

describeOnTargets("payment method channel offer", (getDb) => {
  it("a method assigned only to channel B is offered for B and not for A", async () => {
    const s = await paymentMethodHarness(getDb())
    await createPaymentMethod(s.ctx, {
      code: "bank-transfer",
      name: "Bank transfer",
      handlerCode: "bankTransfer",
      handlerArgs: { accountName: "Acme", iban: "TR120000000000000000000001" },
    })
    // create linked it to A; move it to B only.
    await setPaymentMethodChannels(s.ctx, {
      code: "bank-transfer",
      channelIds: [s.channelB.publicId],
    })

    const registry = createPaymentRegistry(await loadPaymentMethods(s.p), { bankTransfer })
    expect(registry.forChannel(s.channelA.id).map((m) => m.code)).toEqual([])
    expect(registry.forChannel(s.channelB.id).map((m) => m.code)).toEqual(["bank-transfer"])
  })

  it("an empty channel set is offered nowhere", async () => {
    const s = await paymentMethodHarness(getDb())
    await createPaymentMethod(s.ctx, {
      code: "bank-transfer",
      name: "Bank transfer",
      handlerCode: "bankTransfer",
      handlerArgs: { accountName: "Acme", iban: "TR120000000000000000000001" },
    })
    await setPaymentMethodChannels(s.ctx, { code: "bank-transfer", channelIds: [] })

    const registry = createPaymentRegistry(await loadPaymentMethods(s.p), { bankTransfer })
    expect(registry.forChannel(s.channelA.id)).toEqual([])
    expect(registry.forChannel(s.channelB.id)).toEqual([])
  })
})
