import { createAdminUser } from "@openmers/test-utils"
import { afterEach, describe, expect, it } from "vitest"
import { rpcTestClient } from "../rpc/__testing__/hc"
import { channelId, twoChannels } from "./__testing__/twoChannels"
import type { Json } from "./agent/__testing__/harness"
import { closeAll } from "./agent/__testing__/harness"
import { cookieOf, HOST, NOW, pair } from "./products/__testing__/harness"

afterEach(closeAll)

/** Two channels plus a manager whose only role (admin management) is bound to the wholesale channel. */
async function withManager() {
  const t = await twoChannels()
  const { h } = t
  await createAdminUser(h.sqlite.write, {
    publicId: "adm_manager",
    email: "manager@example.com",
    password: "manager-123456",
    role: {
      code: "wholesale_admins",
      permissions: ["admins:read", "admins:write", "roles:read", "promotions:read"],
      channelId: channelId(h, "chn_wholesale"),
    },
    now: NOW,
  })
  const login = await h.call("auth/login", {
    email: "manager@example.com",
    password: "manager-123456",
  })
  const cookie = pair(cookieOf(login))
  const asManager = async (path: string, input: unknown, channel = "wholesale") => {
    const res = await h.app.request(`http://${HOST}/rpc/admin/${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie,
        ...(channel ? { "x-openmers-channel": channel } : {}),
      },
      body: JSON.stringify({ json: input }),
    })
    return { status: res.status, body: ((await res.json()) as { json: Json }).json }
  }
  return { ...t, asManager }
}

describe("admin roles and admins for a channel-bound manager", () => {
  it("grants only roles it holds, only in its channel, never to itself", async () => {
    const { h, b, asOwner, asManager } = await withManager()
    const viewer = await asOwner("roles/create", {
      code: "viewer",
      name: "Viewer",
      permissions: ["promotions:read"],
    })
    expect(viewer.status).toBe(200)
    const writer = await asOwner("roles/create", {
      code: "writer",
      name: "Writer",
      permissions: ["promotions:write"],
    })
    const roleId = viewer.body.publicId as string
    const permissions = await asOwner("roles/permissions", {})
    expect(permissions.body).toEqual(expect.arrayContaining(["promotions:read", "roles:write"]))

    const grant = (input: Record<string, unknown>, channel?: string) =>
      asManager("admins/assign", { adminId: "adm_wholesale", roleId, ...input }, channel)
    expect((await grant({ channelId: "chn_wholesale" })).status).toBe(200)
    expect((await grant({ channelId: "chn_main" })).status).toBe(403)
    expect((await grant({ channelId: null })).status).toBe(403)
    expect((await grant({ channelId: "chn_wholesale", roleId: writer.body.publicId })).status).toBe(
      403,
    )
    expect((await grant({ channelId: "chn_main" }, "")).status).toBe(403)
    expect(
      (await asManager("admins/assign", { adminId: "adm_manager", roleId, channelId: null }))
        .status,
    ).toBe(403)
    expect((await asManager("roles/create", { code: "x", name: "X" })).status).toBe(403)

    // The grant bumped the target's session_version: its open session is gone.
    expect(
      (await rpcTestClient(h.app, HOST, b).admin.promotions.list.$post({ json: {} })).status,
    ).toBe(401)
    const target = await asManager("admins/get", { publicId: "adm_wholesale" })
    expect(target.body).toMatchObject({
      assignments: expect.arrayContaining([
        { roleId, roleCode: "viewer", channelId: "chn_wholesale" },
      ]),
    })
  })

  it("invites with assignments under the same rule; the invited admin holds them", async () => {
    const { h, asOwner, asManager } = await withManager()
    const viewer = await asOwner("roles/create", {
      code: "viewer",
      name: "Viewer",
      permissions: ["promotions:read"],
    })
    const roleId = viewer.body.publicId as string
    const denied = await asManager("invites/create", {
      email: "new@example.com",
      assignments: [{ roleId, channelId: "chn_main" }],
    })
    expect(denied.status).toBe(403)
    expect(
      h.sqlite.write
        .prepare("SELECT count(*) FROM admin_users WHERE email = ?")
        .pluck()
        .get("new@example.com"),
    ).toBe(0)

    const invited = await asManager("invites/create", {
      email: "new@example.com",
      assignments: [{ roleId, channelId: "chn_wholesale" }],
    })
    expect(invited.status).toBe(200)
    expect(
      (await asManager("admins/get", { publicId: invited.body.adminId as string })).body,
    ).toMatchObject({
      status: "invited",
      assignments: [{ roleId, channelId: "chn_wholesale" }],
    })
  })

  it("maps the SuperAdmin guards and keeps status changes away from yourself", async () => {
    const { asOwner } = await withManager()
    const roles = (await asOwner("roles/list", {})).body as { code: string; publicId: string }[]
    const superAdmin = roles.find((r) => r.code === "SuperAdmin")?.publicId
    expect((await asOwner("roles/delete", { publicId: superAdmin })).status).toBe(409)
    const admins = (await asOwner("admins/list", {})).body as { publicId: string }[]
    const owner = admins[0]?.publicId
    expect(
      (await asOwner("admins/setStatus", { adminId: owner, status: "suspended" })).status,
    ).toBe(403)
    expect(
      (await asOwner("admins/setStatus", { adminId: "adm_wholesale", status: "suspended" })).status,
    ).toBe(200)
  })
})
