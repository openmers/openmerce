import { createAdminUser } from "@openmers/test-utils"
import { describe, expect, it } from "vitest"
import { channelId, twoChannels } from "./__testing__/twoChannels"
import { cookieOf, NOW, pair } from "./products/__testing__/harness"

type Setup = Awaited<ReturnType<typeof twoChannels>>

/** A second wholesale-bound admin holding `permissions` on the wholesale channel only. */
async function wholesaleAdmin(t: Setup, code: string, permissions: string[]) {
  const email = `${code}@example.com`
  const password = `${code}-password-1`
  await createAdminUser(t.h.sqlite.write, {
    name: code,
    email,
    password,
    role: { code, permissions, channelId: channelId(t.h, "chn_wholesale") },
    now: NOW,
  })
  const cookie = pair(cookieOf(await t.h.call("auth/login", { email, password })))
  return (path: string, input: unknown) =>
    t.send(path, input, { cookie, "x-openmers-channel": "wholesale" })
}

describe("a channel-bound admin cannot reach other channels", () => {
  it("collections: parent must be accessible on create and move", async () => {
    const { asB, asOwner } = await twoChannels()
    const EN = [{ lang: "en", name: "C" }]
    const main = (await asOwner("collections/create", { translations: EN })).body.publicId
    const own = (await asB("collections/create", { translations: EN })).body.publicId
    expect((await asB("collections/create", { translations: EN, parentId: main })).status).toBe(404)
    expect(
      (await asB("collections/move", { publicId: own, parentId: main, position: 0 })).status,
    ).toBe(404)
    expect(
      (await asB("collections/move", { publicId: own, parentId: null, position: 0 })).status,
    ).toBe(200)
  })

  it("facets/get hides values not linked to the request channel", async () => {
    const { asB, asOwner } = await twoChannels()
    const EN = [{ lang: "en", name: "V" }]
    await asOwner("facets/create", { code: "color", translations: EN })
    await asOwner("facets/setChannels", {
      code: "color",
      channelIds: ["chn_main", "chn_wholesale"],
    })
    for (const [code, channelIds] of [
      ["red", ["chn_main"]],
      ["blue", ["chn_wholesale"]],
    ] as const) {
      await asOwner("facets/values/create", { facetCode: "color", code, translations: EN })
      await asOwner("facets/values/setChannels", { facetCode: "color", code, channelIds })
    }
    const codes = (r: { body: { values: { code: string }[] } }) => r.body.values.map((v) => v.code)
    expect(codes(await asB("facets/get", { code: "color" }))).toEqual(["blue"])
    expect(codes(await asOwner("facets/get", { code: "color" }))).toEqual(["blue", "red"])
  })

  it("tax rates and presets are shared, so they need settings:write on all channels", async () => {
    const { asB, asOwner } = await twoChannels()
    // An unknown zone is 404 past the gate, so 403 proves the gate ran first.
    const rate = { zoneId: "zon_missing", categoryCode: "standard", rateBp: 1234 }
    expect((await asB("tax/rates/set", rate)).status).toBe(403)
    expect((await asOwner("tax/rates/set", rate)).status).toBe(404)
    const country = (await asOwner("tax/presets/list", {})).body.items[0].country
    expect((await asB("tax/presets/use", { country })).status).toBe(403)
  })

  it("the reviews switch needs settings:write on all channels", async () => {
    const { asB, asOwner } = await twoChannels()
    expect((await asB("reviews/settings/update", { enabled: false })).status).toBe(403)
    expect((await asOwner("reviews/settings/update", { enabled: false })).status).toBe(200)
  })

  it("the outbox needs its permission on all channels", async () => {
    const t = await twoChannels()
    const ops = await wholesaleAdmin(t, "outbox_ops", ["outbox:read", "outbox:write"])
    expect((await ops("outbox/list", {})).status).toBe(403)
    expect((await ops("outbox/listDead", {})).status).toBe(403)
    expect((await ops("outbox/requeue", { id: "obx_missing" })).status).toBe(403)
    expect((await t.asOwner("outbox/list", {})).status).toBe(200)
  })

  it("roles/update refuses a role assigned on a channel the admin cannot grant on", async () => {
    const t = await twoChannels()
    await createAdminUser(t.h.sqlite.write, {
      name: "Main",
      email: "main-staff@example.com",
      password: "main-staff-123",
      role: {
        code: "main_staff",
        permissions: ["orders:read"],
        channelId: channelId(t.h, "chn_main"),
      },
      now: NOW,
    })
    const roleId = (code: string) =>
      (
        t.h.sqlite.write.prepare("SELECT public_id FROM roles WHERE code = ?").get(code) as {
          public_id: string
        }
      ).public_id
    const ops = await wholesaleAdmin(t, "role_ops", ["roles:read", "roles:write"])
    const rename = (code: string) =>
      ops("roles/update", { publicId: roleId(code), patch: { name: "Renamed" } })
    expect((await rename("main_staff")).status).toBe(403)
    expect((await rename("wholesale_all")).status).toBe(200)
  })
})
