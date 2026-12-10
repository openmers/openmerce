import { RpcError } from "@openmers/contract/client"
import { describe, expect, it, vi } from "vitest"
import { runListAction, runUpdateAddress } from "./accountAddressesActions"
import type { ShopClient } from "./api"

const CONTEXT = {
  listPath: "/tr/account/addresses",
  editPath: "/tr/account/addresses/adr_1",
  signInPath: "/tr/account/sign-in",
}

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

const FIELDS = {
  addressLine1: " 1 Main St ",
  city: " London ",
  country: " gb ",
  version: "2",
}

function fakeClient() {
  const addresses = {
    list: vi.fn(),
    create: vi.fn().mockResolvedValue({ id: "adr_9", version: 3 }),
    update: vi.fn().mockResolvedValue({ version: 3 }),
    delete: vi.fn().mockResolvedValue({ version: 3 }),
    setDefault: vi.fn().mockResolvedValue({ version: 3 }),
  }
  return { client: { account: { addresses } } as unknown as ShopClient, addresses }
}

const ADDRESS = {
  label: null,
  firstName: null,
  lastName: null,
  company: null,
  addressLine1: "1 Main St",
  addressLine2: null,
  city: "London",
  region: null,
  district: null,
  postalCode: null,
  country: "GB",
  phone: null,
  taxId: null,
  taxIdType: null,
}

describe("runListAction", () => {
  it("creates with the list version, parsed address and checked flags", async () => {
    const { client, addresses } = fakeClient()
    const result = await runListAction(
      form({ action: "create", ...FIELDS, defaultShipping: "on" }),
      client,
      CONTEXT,
    )
    expect(addresses.create).toHaveBeenCalledWith({
      version: 2,
      address: ADDRESS,
      defaultShipping: true,
      defaultBilling: false,
    })
    expect(result).toEqual({
      kind: "redirect",
      location: "/tr/account/addresses?status=created",
      status: 303,
    })
  })

  it("deletes with the id and version", async () => {
    const { client, addresses } = fakeClient()
    const result = await runListAction(
      form({ action: "delete", id: "adr_1", version: "2" }),
      client,
      CONTEXT,
    )
    expect(addresses.delete).toHaveBeenCalledWith({ id: "adr_1", version: 2 })
    expect(result).toEqual({
      kind: "redirect",
      location: "/tr/account/addresses?status=deleted",
      status: 303,
    })
  })

  it("sets a default with the requested kind", async () => {
    const { client, addresses } = fakeClient()
    const result = await runListAction(
      form({ action: "setDefault", id: "adr_1", version: "2", kind: "billing" }),
      client,
      CONTEXT,
    )
    expect(addresses.setDefault).toHaveBeenCalledWith({ id: "adr_1", version: 2, kind: "billing" })
    expect(result).toEqual({
      kind: "redirect",
      location: "/tr/account/addresses?status=default_set",
      status: 303,
    })
  })

  it("maps a version conflict to the stale code", async () => {
    const { client, addresses } = fakeClient()
    addresses.create.mockRejectedValue(new RpcError("CONFLICT"))
    const result = await runListAction(form({ action: "create", ...FIELDS }), client, CONTEXT)
    expect(result).toEqual({
      kind: "redirect",
      location: "/tr/account/addresses?error=stale",
      status: 303,
    })
  })

  it("rejects bad input before calling the API", async () => {
    const { client, addresses } = fakeClient()
    const result = await runListAction(
      form({ action: "create", ...FIELDS, country: "GBR" }),
      client,
      CONTEXT,
    )
    expect(addresses.create).not.toHaveBeenCalled()
    expect(result).toEqual({
      kind: "redirect",
      location: "/tr/account/addresses?error=invalid",
      status: 303,
    })
  })

  it("redirects to sign-in when the API answers unauthenticated", async () => {
    const { client, addresses } = fakeClient()
    addresses.delete.mockRejectedValue(new RpcError("UNAUTHENTICATED"))
    const result = await runListAction(
      form({ action: "delete", id: "adr_1", version: "2" }),
      client,
      CONTEXT,
    )
    expect(result).toEqual({ kind: "redirect", location: "/tr/account/sign-in", status: 302 })
  })

  it("answers 404 for an unknown or foreign address id", async () => {
    const { client, addresses } = fakeClient()
    addresses.setDefault.mockRejectedValue(new RpcError("NOT_FOUND"))
    const result = await runListAction(
      form({ action: "setDefault", id: "adr_x", version: "2", kind: "shipping" }),
      client,
      CONTEXT,
    )
    expect(result).toEqual({ kind: "missing" })
  })
})

describe("runUpdateAddress", () => {
  it("updates with the id and version and returns to the list", async () => {
    const { client, addresses } = fakeClient()
    const result = await runUpdateAddress(form(FIELDS), client, CONTEXT, "adr_1")
    expect(addresses.update).toHaveBeenCalledWith({ id: "adr_1", version: 2, address: ADDRESS })
    expect(result).toEqual({
      kind: "redirect",
      location: "/tr/account/addresses?status=updated",
      status: 303,
    })
  })

  it("shows stale and invalid codes on the edit page", async () => {
    const { client, addresses } = fakeClient()
    addresses.update.mockRejectedValue(new RpcError("CONFLICT"))
    expect(await runUpdateAddress(form(FIELDS), client, CONTEXT, "adr_1")).toEqual({
      kind: "redirect",
      location: "/tr/account/addresses/adr_1?error=stale",
      status: 303,
    })
    const bad = await runUpdateAddress(form({ ...FIELDS, version: "" }), client, CONTEXT, "adr_1")
    expect(bad).toEqual({
      kind: "redirect",
      location: "/tr/account/addresses/adr_1?error=invalid",
      status: 303,
    })
  })
})
