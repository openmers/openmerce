import { describeOnTargets } from "@openmers/test-utils"
import { expect, it } from "vitest"
import { pageHarness } from "../__testing__/harness"
import { createPage } from "../createPage"
import { setPageChannels } from "../setPageChannels"
import { updatePage } from "../updatePage"
import { getLegalRoleAssignment, setLegalRoleAssignment } from "./legalRoleAssignment"

describeOnTargets("legal role assignment", (getDb) => {
  it("stores only published pages linked to the channel", async () => {
    const s = await pageHarness(getDb())
    const terms = await createPage(s.ctx, { translations: [{ lang: "en", title: "Terms" }] })

    await expect(setLegalRoleAssignment(s.ctx, { terms: terms.publicId })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })

    await updatePage(s.ctx, {
      publicId: terms.publicId,
      version: 0,
      patch: { status: "published" },
    })

    const saved = await setLegalRoleAssignment(s.ctx, {
      terms: terms.publicId,
      privacy: null,
    })
    expect(saved).toEqual({
      terms: terms.publicId,
      privacy: null,
      returns: null,
      shipping: null,
      "distance-sales": null,
    })
    expect(await getLegalRoleAssignment(s.ctx)).toEqual(saved)

    await expect(setLegalRoleAssignment(s.ctx, { terms: "pg_0000000000" })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
  })

  it("rejects a published page linked only to another channel", async () => {
    const s = await pageHarness(getDb())
    const other = await createPage(
      { ...s.ctx, channel: s.channelB },
      { status: "published", translations: [{ lang: "en", title: "Other" }] },
    )
    await setPageChannels(
      { ...s.ctx, channel: s.channelB },
      {
        publicId: other.publicId,
        channelIds: [s.channelB.publicId],
      },
    )

    await expect(setLegalRoleAssignment(s.ctx, { returns: other.publicId })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    })
    expect(await getLegalRoleAssignment(s.ctx)).toEqual({
      terms: null,
      privacy: null,
      returns: null,
      shipping: null,
      "distance-sales": null,
    })
  })
})
