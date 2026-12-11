import type { ShopClient } from "./api"

// Image personalization for the JS-free storefront: the product form posts the file as multipart to
// the storefront server, which runs the API's upload flow (ticket → `PUT` → confirm) with the
// visitor's cart cookie. The line only ever gets the media id the API issued for this cart.

const IMAGE_FIELD = /^personalization\[image\]\[([a-z][a-z0-9_]{0,39})\]$/

/** Body cap for a multipart cart post: the API's 10 MB image limit plus form overhead. */
export const MAX_UPLOAD_BODY = 11 * 1024 * 1024

/** A file the API refused (type, size, dimensions) or that could not be stored. */
export class UploadRefused extends Error {}

/**
 * Uploads every chosen image field and returns `key → media id`. An empty file input (nothing
 * chosen) is skipped; text sent under an image field name is ignored, never trusted as a reference.
 */
export async function uploadPersonalizationImages(
  formData: FormData,
  api: ShopClient,
  put: typeof fetch = fetch,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const [name, entry] of formData.entries()) {
    const key = IMAGE_FIELD.exec(name)?.[1]
    if (!key || typeof entry === "string" || entry.size === 0) continue
    // The API refuses a type or size outside its policy before any byte is sent.
    const ticket = await api.uploads
      .create({ mime: entry.type, bytes: entry.size })
      .catch((error: unknown) => {
        throw new UploadRefused("ticket refused", { cause: error })
      })
    const stored = await put(ticket.uploadUrl, {
      method: "PUT",
      headers: ticket.headers,
      body: await entry.arrayBuffer(),
    })
    if (!stored.ok) throw new UploadRefused(`storage answered ${stored.status}`)
    const confirmed = await api.uploads.confirm({ id: ticket.id })
    if (confirmed.status !== "ready") throw new UploadRefused(confirmed.reason ?? "rejected")
    out[key] = confirmed.id
  }
  return out
}
