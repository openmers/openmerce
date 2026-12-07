import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import {
  count,
  paymentMethodHarness,
  paymentMethodId,
  seedReservationReference,
} from "./__testing__/harness"
import { createPaymentMethod } from "./createPaymentMethod"
import { deletePaymentMethod } from "./deletePaymentMethod"
import { getPaymentMethod } from "./getPaymentMethod"
import { listPaymentMethods } from "./listPaymentMethods"
import { setPaymentMethodChannels } from "./setPaymentMethodChannels"
import { updatePaymentMethod } from "./updatePaymentMethod"

const IBAN = "TR120000000000000000000001"
const BANK = {
  code: "bank-transfer",
  name: "Bank transfer",
  handlerCode: "bankTransfer",
  handlerArgs: { accountName: "Acme", iban: IBAN },
}

describeOnTargets("payment method admin", (getDb) => {
  it("create validates handler arguments, links the caller's channel and audits", async () => {
    const s = await paymentMethodHarness(getDb())
    const created = await createPaymentMethod(s.ctx, BANK)
    expect(created.code).toBe("bank-transfer")
    const detail = await getPaymentMethod(s.ctx, created.code)
    expect(detail).toMatchObject({
      code: "bank-transfer",
      name: "Bank transfer",
      position: 0,
      handlerCode: "bankTransfer",
      handlerArgs: { accountName: "Acme", iban: IBAN, expiresInHours: 72 },
      checkerCode: null,
      enabled: true,
      channelIds: [s.channelA.publicId],
    })
    expect(count(getDb(), "audit_log", "action = 'settings:write'")).toBe(1)
    expect(count(getDb(), "outbox", "event = 'payment_method.changed'")).toBe(1)

    await expect(
      createPaymentMethod(s.ctx, { ...BANK, code: "unknown", handlerCode: "nope" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      createPaymentMethod(s.ctx, {
        ...BANK,
        code: "bad-args",
        handlerArgs: { accountName: "Acme" },
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(count(getDb(), "payment_methods")).toBe(1)
  })

  it("create rejects a secret-looking argument key without echoing its value", async () => {
    const s = await paymentMethodHarness(getDb())
    await expect(
      createPaymentMethod(s.ctx, {
        code: "cod",
        name: "Cash",
        handlerCode: "cashOnDelivery",
        handlerArgs: { fee: 0, providerSecret: "super-value" },
      }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: expect.stringContaining("secrets vault"),
    })
    await expect(
      createPaymentMethod(s.ctx, {
        code: "cod2",
        name: "Cash",
        handlerCode: "cashOnDelivery",
        checkerCode: "unknown-checker",
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(count(getDb(), "payment_methods")).toBe(0)
  })

  it("update revalidates the effective handler pair and reports NOT_FOUND", async () => {
    const s = await paymentMethodHarness(getDb())
    await createPaymentMethod(s.ctx, BANK)
    await updatePaymentMethod(s.ctx, {
      code: "bank-transfer",
      patch: {
        name: "Bank",
        position: 3,
        enabled: false,
        handlerArgs: { accountName: "Acme Ltd", iban: IBAN },
      },
    })
    expect(await getPaymentMethod(s.ctx, "bank-transfer")).toMatchObject({
      name: "Bank",
      position: 3,
      enabled: false,
      handlerArgs: { accountName: "Acme Ltd", iban: IBAN, expiresInHours: 72 },
    })
    await expect(
      updatePaymentMethod(s.ctx, {
        code: "bank-transfer",
        patch: { handlerCode: "nope" },
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      updatePaymentMethod(s.ctx, { code: "missing", patch: { name: "x" } }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("delete refuses a method a reservation references (disable it instead) and keeps it", async () => {
    const s = await paymentMethodHarness(getDb())
    await createPaymentMethod(s.ctx, BANK)
    seedReservationReference(getDb(), s.channelA.id, paymentMethodId(getDb(), "bank-transfer"))
    await expect(deletePaymentMethod(s.ctx, { code: "bank-transfer" })).rejects.toMatchObject({
      code: "CONFLICT",
      message: expect.stringContaining("disable it instead"),
    })
    expect(await getPaymentMethod(s.ctx, "bank-transfer")).not.toBeNull()
    expect(count(getDb(), "payment_method_channels")).toBe(1)
    await expect(deletePaymentMethod(s.ctx, { code: "missing" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    })
  })

  it("deletes an unused method with its channel links", async () => {
    const s = await paymentMethodHarness(getDb())
    await createPaymentMethod(s.ctx, BANK)
    await deletePaymentMethod(s.ctx, { code: "bank-transfer" })
    expect(await getPaymentMethod(s.ctx, "bank-transfer")).toBeNull()
    expect(count(getDb(), "payment_method_channels")).toBe(0)
  })

  it("setChannels replaces the set, accepts an empty set, and rejects unknown channels", async () => {
    const s = await paymentMethodHarness(getDb())
    await createPaymentMethod(s.ctx, BANK)
    await setPaymentMethodChannels(s.ctx, {
      code: "bank-transfer",
      channelIds: [s.channelB.publicId],
    })
    expect((await getPaymentMethod(s.ctx, "bank-transfer"))?.channelIds).toEqual([
      s.channelB.publicId,
    ])
    await setPaymentMethodChannels(s.ctx, { code: "bank-transfer", channelIds: [] })
    expect((await getPaymentMethod(s.ctx, "bank-transfer"))?.channelIds).toEqual([])
    await expect(
      setPaymentMethodChannels(s.ctx, { code: "bank-transfer", channelIds: ["chn_missing"] }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })

  it("lists the request channel and unassigned, but not other channels'", async () => {
    const s = await paymentMethodHarness(getDb())
    const onA = await createPaymentMethod(s.ctx, BANK)
    const onB = await createPaymentMethod(s.ctx, { ...BANK, code: "bank-b", name: "Bank B" })
    await setPaymentMethodChannels(s.ctx, {
      code: onB.code,
      channelIds: [s.channelB.publicId],
    })
    const unassigned = await createPaymentMethod(s.ctx, {
      ...BANK,
      code: "bank-none",
      name: "None",
    })
    await setPaymentMethodChannels(s.ctx, { code: unassigned.code, channelIds: [] })

    const listedA = await listPaymentMethods(s.ctx, { limit: 10 })
    expect(listedA.items.map((item) => item.code).sort()).toEqual(
      [onA.code, unassigned.code].sort(),
    )
    const listedB = await listPaymentMethods({ platform: s.p, channel: s.channelB }, { limit: 10 })
    expect(listedB.items.map((item) => item.code).sort()).toEqual(
      [onB.code, unassigned.code].sort(),
    )
    await expect(listPaymentMethods(s.ctx, { cursor: "bad" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
  })
})
