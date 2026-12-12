import { RpcError } from "@openmers/contract/client"
import { describe, expect, it, vi } from "vitest"
import type { ShopClient } from "./api"
import {
  claimDownload,
  downloadErrorMessage,
  downloadRedirect,
  postedDownloadId,
  toDownloadModels,
} from "./orderDownloads"

const client = (claim: ReturnType<typeof vi.fn>) =>
  ({ downloads: { claim } }) as unknown as ShopClient
const form = (value?: string) => {
  const data = new FormData()
  if (value !== undefined) data.set("download", value)
  return data
}

describe("order downloads", () => {
  it("tells a download POST from other forms and accepts only ent_ ids", () => {
    expect(postedDownloadId(form(" ent_abc "))).toBe("ent_abc")
    expect(postedDownloadId(form())).toBeNull()
    expect(postedDownloadId(form("med_abc"))).toBeNull()
    expect(postedDownloadId(form(`ent_${"a".repeat(64)}`))).toBeNull()
  })

  it("sends the guest token with the claim and returns the signed link", async () => {
    const claim = vi.fn().mockResolvedValue({ url: "https://files.test/signed" })
    expect(await claimDownload(client(claim), "ent_1", "otk_a")).toEqual({
      url: "https://files.test/signed",
    })
    expect(claim).toHaveBeenCalledWith({ id: "ent_1", token: "otk_a" })
    await claimDownload(client(claim), "ent_1")
    expect(claim).toHaveBeenLastCalledWith({ id: "ent_1" })
  })

  it("refuses someone else's entitlement without a link", async () => {
    const claim = vi.fn().mockRejectedValue(new RpcError("NOT_FOUND"))
    const result = await claimDownload(client(claim), "ent_other", "otk_mine")
    expect(result).toEqual({ error: "download_unavailable" })
    expect(downloadErrorMessage("download_unavailable")).toContain("no longer available")
  })

  it("maps exhausted or revoked downloads and lets a lost session surface", async () => {
    const unavailable = vi.fn().mockRejectedValue(new RpcError("DOWNLOAD_UNAVAILABLE"))
    expect(await claimDownload(client(unavailable), "ent_1")).toEqual({
      error: "download_unavailable",
    })
    const signedOut = vi.fn().mockRejectedValue(new RpcError("UNAUTHENTICATED"))
    await expect(claimDownload(client(signedOut), "ent_1")).rejects.toBeInstanceOf(RpcError)
    expect(downloadErrorMessage("no_items")).toBeNull()
    expect(downloadErrorMessage("constructor")).toBeNull()
    expect(downloadErrorMessage("toString")).toBeNull()
  })

  it("marks expired and exhausted entitlements as unavailable", () => {
    const now = Date.UTC(2026, 0, 10)
    const models = toDownloadModels(
      [
        { id: "ent_1", label: "Manual", remaining: 2, expiresAt: now + 1 },
        { id: "ent_2", label: "Old", remaining: 3, expiresAt: now },
        { id: "ent_3", label: "Used", remaining: 0, expiresAt: now + 1 },
      ],
      "en",
      now,
    )
    expect(models.map((m) => m.available)).toEqual([true, false, false])
    expect(models[1]?.note).toBe("Expired")
    expect(models[2]?.note).toBe("Download limit reached")
  })

  it("redirects to the link without caching it or leaking the page as referrer", () => {
    const response = downloadRedirect("https://files.test/signed")
    expect(response.status).toBe(303)
    expect(response.headers.get("location")).toBe("https://files.test/signed")
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.get("referrer-policy")).toBe("no-referrer")
  })
})
