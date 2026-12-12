import { RpcError } from "@openmers/contract/client"
import type { ShopClient } from "./api"
import { ownValue } from "./ownValue"

// Digital downloads block of the order pages. The page lists entitlements only; a download is a
// form POST that the server answers with a 303 to the short-lived signed link, so no signed URL is
// ever rendered into HTML. Ownership is enforced by the API (own order, or the guest token).

type DownloadItem = Awaited<ReturnType<ShopClient["downloads"]["list"]>>["items"][number]

export type DownloadModel = { id: string; label: string; note: string; available: boolean }

/** Form field carrying the entitlement id; its presence tells a download POST from a return. */
export const DOWNLOAD_FIELD = "download"

const UNAVAILABLE = "download_unavailable"
const FAILED = "download_failed"

const DOWNLOAD_ERROR_MESSAGES: Record<string, string> = {
  [UNAVAILABLE]:
    "This download is no longer available: it has expired, reached its limit or was revoked.",
  [FAILED]: "The download could not be started. Please try again in a moment.",
}

/** Message for a download error code; `null` for codes that belong to other forms. */
export function downloadErrorMessage(code: string | null): string | null {
  return (code && ownValue(DOWNLOAD_ERROR_MESSAGES, code)) || null
}

export function toDownloadModels(
  items: DownloadItem[],
  lang: string,
  now: number,
): DownloadModel[] {
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "medium" })
  return items.map((item) => {
    const expired = item.expiresAt <= now
    const note = expired
      ? "Expired"
      : item.remaining === 0
        ? "Download limit reached"
        : `${item.remaining} downloads left · available until ${date.format(item.expiresAt)}`
    return { id: item.id, label: item.label, note, available: !expired && item.remaining > 0 }
  })
}

/** The entitlement id a download form posted, or `null` when the form is not a download. */
export function postedDownloadId(formData: FormData): string | null {
  const raw = formData.get(DOWNLOAD_FIELD)
  if (typeof raw !== "string") return null
  const id = raw.trim()
  return id.startsWith("ent_") && id.length <= 64 ? id : null
}

/** Claims one download; the guest page passes its token, the account page relies on the session. */
export async function claimDownload(
  api: ShopClient,
  id: string,
  token?: string,
): Promise<{ url: string } | { error: string }> {
  try {
    const { url } = await api.downloads.claim(token === undefined ? { id } : { id, token })
    return { url }
  } catch (error) {
    if (error instanceof RpcError && error.code === "UNAUTHENTICATED") throw error
    // Someone else's entitlement is NOT_FOUND; it reads the same as an unavailable one.
    const known =
      error instanceof RpcError &&
      (error.code === "NOT_FOUND" || error.code === "DOWNLOAD_UNAVAILABLE")
    return { error: known ? UNAVAILABLE : FAILED }
  }
}

/** 303 to the signed link; never cached, and the referrer carries no page path. */
export function downloadRedirect(url: string): Response {
  const headers = { location: url, "cache-control": "no-store", "referrer-policy": "no-referrer" }
  return new Response(null, { status: 303, headers })
}
