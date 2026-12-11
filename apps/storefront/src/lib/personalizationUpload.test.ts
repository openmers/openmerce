import { RpcError } from "@openmers/contract/client"
import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import { UploadRefused, uploadPersonalizationImages } from "./personalizationUpload"

const ticket = { id: "med_1", uploadUrl: "https://media.test/up", headers: {}, expiresAt: 0 }

function client(confirm: { status: "ready" | "rejected"; reason: string | null }) {
  const uploads = {
    create: vi.fn().mockResolvedValue(ticket),
    confirm: vi.fn().mockResolvedValue({ id: "med_1", width: 1, height: 1, ...confirm }),
  }
  return { api: { uploads } as unknown as ShopClient, uploads }
}

function form(file: File | string): FormData {
  const data = new FormData()
  data.set("personalization[image][photo]", file)
  return data
}

const ok = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
const png = new File([new Uint8Array([1, 2, 3])], "a.png", { type: "image/png" })

describe("uploadPersonalizationImages", () => {
  it("uploads a chosen file and returns the issued media id", async () => {
    const { api, uploads } = client({ status: "ready", reason: null })
    expect(await uploadPersonalizationImages(form(png), api, ok)).toEqual({ photo: "med_1" })
    expect(uploads.create).toHaveBeenCalledWith({ mime: "image/png", bytes: 3 })
    expect(ok).toHaveBeenCalledWith(ticket.uploadUrl, expect.objectContaining({ method: "PUT" }))
  })

  it("ignores a typed reference and an empty file input", async () => {
    const { api, uploads } = client({ status: "ready", reason: null })
    expect(await uploadPersonalizationImages(form("med_someone_else"), api, ok)).toEqual({})
    expect(await uploadPersonalizationImages(form(new File([], "")), api, ok)).toEqual({})
    expect(uploads.create).not.toHaveBeenCalled()
  })

  it("refuses a file the API rejects by declared type or by content", async () => {
    const declared = client({ status: "ready", reason: null })
    declared.uploads.create.mockRejectedValue(new RpcError("INVALID_INPUT", { status: 400 }))
    await expect(uploadPersonalizationImages(form(png), declared.api, ok)).rejects.toThrow(
      UploadRefused,
    )

    const sniffed = client({ status: "rejected", reason: "type" })
    await expect(uploadPersonalizationImages(form(png), sniffed.api, ok)).rejects.toThrow(
      UploadRefused,
    )
  })

  it("refuses when storage does not accept the bytes", async () => {
    const { api, uploads } = client({ status: "ready", reason: null })
    const failed = vi.fn().mockResolvedValue(new Response(null, { status: 403 }))
    await expect(uploadPersonalizationImages(form(png), api, failed)).rejects.toThrow(UploadRefused)
    expect(uploads.confirm).not.toHaveBeenCalled()
  })
})
