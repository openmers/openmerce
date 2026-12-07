import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import {
  count,
  seedCartReference,
  shippingMethodHarness,
  shippingMethodId,
} from "./__testing__/harness"
import { createShippingMethod } from "./createShippingMethod"
import { deleteShippingMethod } from "./deleteShippingMethod"
import { getShippingMethod } from "./getShippingMethod"
import { listShippingMethods } from "./listShippingMethods"
import { setShippingMethodChannels } from "./setShippingMethodChannels"
import { updateShippingMethod } from "./updateShippingMethod"

const BASE = {
  name: " Flat ",
  calculatorCode: "flat",
  calculatorArgs: { amount: 500 },
  taxCategoryCode: "standard",
}

describeOnTargets("shipping method admin", (getDb) => {
  it("create links the caller's channel, validates arguments and audits", async () => {
    const s = await shippingMethodHarness(getDb())
    const created = await createShippingMethod(s.ctx, BASE)
    expect(created.publicId).toMatch(/^shm_/)
    const detail = await getShippingMethod(s.ctx, created.publicId)
    expect(detail).toMatchObject({
      name: "Flat",
      calculatorCode: "flat",
      calculatorArgs: { amount: 500 },
      taxCategoryCode: "standard",
      channelIds: [s.channelA.publicId],
    })
    expect(count(getDb(), "audit_log", "action = 'settings:write'")).toBe(1)
    expect(count(getDb(), "outbox", "event = 'shipping_method.changed'")).toBe(1)
  })

  it("create rejects an unknown calculator, invalid arguments and unknown references", async () => {
    const s = await shippingMethodHarness(getDb())
    await expect(
      createShippingMethod(s.ctx, { ...BASE, calculatorCode: "nope" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      createShippingMethod(s.ctx, { ...BASE, calculatorArgs: { amount: -1 } }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      createShippingMethod(s.ctx, { ...BASE, zoneId: "zon_missing" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      createShippingMethod(s.ctx, { ...BASE, taxCategoryCode: "nope" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    expect(count(getDb(), "shipping_methods")).toBe(0)
  })

  it("update changes fields and revalidates the effective calculator pair", async () => {
    const s = await shippingMethodHarness(getDb())
    const created = await createShippingMethod(s.ctx, BASE)
    await updateShippingMethod(s.ctx, {
      publicId: created.publicId,
      patch: { name: "Express", calculatorArgs: { amount: 700 } },
    })
    expect(await getShippingMethod(s.ctx, created.publicId)).toMatchObject({
      name: "Express",
      calculatorArgs: { amount: 700 },
      calculatorCode: "flat",
    })
    await expect(
      updateShippingMethod(s.ctx, {
        publicId: created.publicId,
        patch: { calculatorCode: "weightTier" },
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
    await expect(
      updateShippingMethod(s.ctx, { publicId: "shm_missing", patch: { name: "x" } }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" })
  })

  it("delete refuses a method a cart references; an unused method is deleted with its links", async () => {
    const s = await shippingMethodHarness(getDb())
    const used = await createShippingMethod(s.ctx, { ...BASE, name: "Used" })
    seedCartReference(getDb(), s.channelA.id, shippingMethodId(getDb(), used.publicId))
    await expect(deleteShippingMethod(s.ctx, { publicId: used.publicId })).rejects.toMatchObject({
      code: "CONFLICT",
      message: expect.stringContaining("in use"),
    })

    const unused = await createShippingMethod(s.ctx, { ...BASE, name: "Unused" })
    await deleteShippingMethod(s.ctx, { publicId: unused.publicId })
    expect(await getShippingMethod(s.ctx, unused.publicId)).toBeNull()
    expect(count(getDb(), "shipping_method_channels")).toBe(1) // only the used method's link remains
  })

  it("setChannels replaces the set, accepts an empty set, and rejects unknown channels", async () => {
    const s = await shippingMethodHarness(getDb())
    const created = await createShippingMethod(s.ctx, BASE)
    await setShippingMethodChannels(s.ctx, {
      publicId: created.publicId,
      channelIds: [s.channelB.publicId],
    })
    expect((await getShippingMethod(s.ctx, created.publicId))?.channelIds).toEqual([
      s.channelB.publicId,
    ])
    await setShippingMethodChannels(s.ctx, { publicId: created.publicId, channelIds: [] })
    expect((await getShippingMethod(s.ctx, created.publicId))?.channelIds).toEqual([])
    await expect(
      setShippingMethodChannels(s.ctx, { publicId: created.publicId, channelIds: ["chn_missing"] }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" })
  })

  it("lists the request channel and unassigned, but not other channels'", async () => {
    const s = await shippingMethodHarness(getDb())
    const onA = await createShippingMethod(s.ctx, { ...BASE, name: "On A" })
    const onB = await createShippingMethod(s.ctx, { ...BASE, name: "On B" })
    await setShippingMethodChannels(s.ctx, {
      publicId: onB.publicId,
      channelIds: [s.channelB.publicId],
    })
    const unassigned = await createShippingMethod(s.ctx, { ...BASE, name: "Nowhere" })
    await setShippingMethodChannels(s.ctx, { publicId: unassigned.publicId, channelIds: [] })

    const listedA = await listShippingMethods(s.ctx, { limit: 10 })
    expect(listedA.items.map((item) => item.publicId).sort()).toEqual(
      [onA.publicId, unassigned.publicId].sort(),
    )
    const listedB = await listShippingMethods({ platform: s.p, channel: s.channelB }, { limit: 10 })
    expect(listedB.items.map((item) => item.publicId).sort()).toEqual(
      [onB.publicId, unassigned.publicId].sort(),
    )
  })

  it("list reports an invalid cursor as INVALID_INPUT", async () => {
    const s = await shippingMethodHarness(getDb())
    await expect(listShippingMethods(s.ctx, { cursor: "bad" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
  })
})
