import type { StorageBody } from "@openmers/core"
import { describe, expect, it } from "vitest"
import type { R2Bucket, R2HttpMetadata, R2Object } from "./bindings"
import { r2Storage } from "./r2"

type Entry = { bytes: Uint8Array; httpMetadata?: R2HttpMetadata }

async function bytesOf(body: StorageBody): Promise<Uint8Array> {
  if (typeof body === "string") return new TextEncoder().encode(body)
  if (body instanceof ArrayBuffer) return new Uint8Array(body)
  if (body instanceof Uint8Array) return body
  return new Uint8Array(await new Response(body).arrayBuffer())
}

type PutCall = { key: string; httpMetadata?: R2HttpMetadata }

function fakeBucket(): {
  bucket: R2Bucket
  entries: Map<string, Entry>
  puts: PutCall[]
  deleted: string[]
} {
  const entries = new Map<string, Entry>()
  const puts: PutCall[] = []
  const deleted: string[] = []
  const meta = (key: string, entry: Entry): R2Object => ({
    key,
    size: entry.bytes.byteLength,
    httpEtag: `"etag-${key}"`,
    httpMetadata: entry.httpMetadata,
  })

  const bucket: R2Bucket = {
    async put(key, value, options) {
      const bytes = await bytesOf(value as StorageBody)
      entries.set(key, { bytes, httpMetadata: options?.httpMetadata })
      puts.push({ key, httpMetadata: options?.httpMetadata })
      return meta(key, entries.get(key) as Entry)
    },
    async get(key) {
      const entry = entries.get(key)
      if (!entry) return null
      return {
        ...meta(key, entry),
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(entry.bytes)
            controller.close()
          },
        }),
      }
    },
    async delete(key) {
      for (const name of Array.isArray(key) ? key : [key]) {
        deleted.push(name)
        entries.delete(name)
      }
    },
    async head(key) {
      const entry = entries.get(key)
      return entry ? meta(key, entry) : null
    },
  }
  return { bucket, entries, puts, deleted }
}

const S3 = {
  endpoint: "https://account.r2.cloudflarestorage.com",
  region: "auto",
  bucket: "media",
  accessKeyId: "REPLACE_ME_ACCESS_KEY",
  secretAccessKey: "REPLACE_ME_SECRET",
  pathStyle: true,
}

describe("r2Storage", () => {
  it("puts, gets, heads and deletes through the binding", async () => {
    const { bucket, puts, deleted } = fakeBucket()
    const storage = r2Storage(bucket, { publicBaseUrl: "https://media.test/" })

    await storage.put("public/a.txt", "hello", { contentType: "text/plain" })
    expect(puts[0]?.httpMetadata).toEqual({
      contentType: "text/plain",
      cacheControl: "public, max-age=31536000, immutable",
    })
    expect(await storage.head("public/a.txt")).toEqual({
      size: 5,
      contentType: "text/plain",
      etag: '"etag-public/a.txt"',
    })

    const object = await storage.get("public/a.txt")
    expect(object && (await new Response(object.body).text())).toBe("hello")
    expect(object?.contentType).toBe("text/plain")

    await storage.delete("public/a.txt")
    expect(deleted).toEqual(["public/a.txt"])
    expect(await storage.head("public/a.txt")).toBeNull()
    expect(await storage.get("public/a.txt")).toBeNull()
  })

  it("does not cache private keys publicly", async () => {
    const { bucket, puts } = fakeBucket()
    await r2Storage(bucket).put("private/x.bin", new Uint8Array([1, 2]), {
      contentType: "application/octet-stream",
    })
    expect(puts[0]?.httpMetadata).toEqual({ contentType: "application/octet-stream" })
  })

  it("builds public URLs from OPENMERS_MEDIA_URL and fails clearly without it", async () => {
    const { bucket } = fakeBucket()
    expect(r2Storage(bucket, { publicBaseUrl: "https://media.test" }).url("public/a.png")).toBe(
      "https://media.test/public/a.png",
    )
    expect(() => r2Storage(bucket).url("public/a.png")).toThrow(/OPENMERS_MEDIA_URL/)
  })

  it("signs URLs through the S3 API when credentials are supplied", async () => {
    const { bucket } = fakeBucket()
    const storage = r2Storage(bucket, {
      publicBaseUrl: "https://media.test",
      s3: S3,
    })
    const url = await storage.signedUrl("private/a.png", {
      method: "PUT",
      expiresIn: 60,
      now: 1_700_000_000_000,
    })
    expect(url).toContain("https://account.r2.cloudflarestorage.com/media/private/a.png")
    expect(url).toContain("X-Amz-Signature=")
  })

  it("names the missing config instead of failing silently without S3 credentials", async () => {
    const { bucket } = fakeBucket()
    const storage = r2Storage(bucket, { publicBaseUrl: "https://media.test" })
    await expect(
      storage.signedUrl("private/a.png", { method: "GET", expiresIn: 60, now: 0 }),
    ).rejects.toThrow(/OPENMERS_S3_ACCESS_KEY_ID/)
  })
})
