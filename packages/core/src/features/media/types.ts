import { DomainError, registerDomainStatus } from "../../errors"
import type { Platform } from "../../platform"
import type { FileMime, SniffedMime } from "./upload/sniffMagic"

/** `channel`: the caller's channel; library rows are visible only in channels they are attached to. */
export type MediaCtx = { platform: Platform; now: number; channel?: { id: number } }

export type MediaErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  /** The client has not uploaded the object yet; confirm may be retried. */
  | "NOT_UPLOADED"
  /** Referenced by a product, digital asset, fulfillment or poster. */
  | "IN_USE"

const MEDIA_STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  NOT_UPLOADED: 409,
  IN_USE: 409,
} as const satisfies Record<MediaErrorCode, number>
registerDomainStatus(MEDIA_STATUS)

export class MediaError extends DomainError<MediaErrorCode> {
  constructor(
    readonly code: MediaErrorCode,
    message: string,
  ) {
    super(message, MEDIA_STATUS[code])
  }
}

/** Server-side limits; the client-declared type and size are checked again on confirm. */
export type UploadPolicy = {
  mimes: readonly (SniffedMime | FileMime)[]
  maxBytes: number
  maxPixels: number
}

/** Customer personalization images: PNG/JPEG/WebP, 10 MB, 8000 px (12-medya). */
export const CUSTOMER_UPLOADS: UploadPolicy = {
  mimes: ["image/png", "image/jpeg", "image/webp"],
  maxBytes: 10 * 1024 * 1024,
  maxPixels: 8000,
}

/** Admin media: raster images including GIF. */
export const ADMIN_UPLOADS: UploadPolicy = {
  mimes: ["image/png", "image/jpeg", "image/webp", "image/gif"],
  maxBytes: 20 * 1024 * 1024,
  maxPixels: 8000,
}

/**
 * Admin private files (digital product downloads): images plus PDF/ZIP/EPUB. Never served by the
 * public URL; read only through a signed link.
 * shortcut: the local disk driver buffers a `PUT` in memory, so the cap stays at 100 MB; raise it
 * once that route streams to disk.
 */
export const PRIVATE_ADMIN_UPLOADS: UploadPolicy = {
  mimes: [...ADMIN_UPLOADS.mimes, "application/pdf", "application/zip", "application/epub+zip"],
  maxBytes: 100 * 1024 * 1024,
  maxPixels: ADMIN_UPLOADS.maxPixels,
}

export const EXTENSIONS: Record<SniffedMime | FileMime, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
  "application/zip": "zip",
  "application/epub+zip": "epub",
}

/** Signed upload and private read links live 15 minutes (12-medya). */
export const LINK_TTL_SECONDS = 900

/** Unconfirmed uploads are swept after one hour. */
export const PENDING_TTL_MS = 3_600_000
