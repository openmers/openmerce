import { PostError } from "../types"

export type PostTagErrorCode = "INVALID_INPUT" | "NOT_FOUND" | "CONFLICT"

/** Tags are global: the shared `PostError` codes are reused so the API maps them the same way. */
export class PostTagError extends PostError {
  constructor(code: PostTagErrorCode, message: string) {
    super(code, message)
    this.name = "PostTagError"
  }
}

export type PostTagTranslationInput = {
  lang: string
  name: string
  slug?: string
}

export type PostTagTranslation = {
  lang: string
  name: string
  slug: string
}

export type CreatePostTagInput = {
  publicId?: string
  translations: readonly PostTagTranslationInput[]
}

export type UpdatePostTagInput = {
  publicId: string
  version: number
  translations: readonly PostTagTranslationInput[]
}

export type PostTagDetail = {
  publicId: string
  version: number
  translations: PostTagTranslation[]
  createdAt: number
  updatedAt: number
}

export type PostTagListItem = {
  publicId: string
  version: number
  name: string
  slug: string
  createdAt: number
  updatedAt: number
}
