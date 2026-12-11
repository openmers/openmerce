import { describe, expect, it } from "vitest"
import type { Env } from "../env"
import { storageFromEnv } from "./storage"

const link = (extra: Partial<Env>) => {
  const env = {
    OPENMERS_STORAGE: "local",
    OPENMERS_STORAGE_DIR: "/tmp/openmers-storage-test",
    OPENMERS_AUTH_SECRET: "x".repeat(32),
    PORT: 3111,
    ...extra,
  } as Env
  return storageFromEnv(env).storage.signedUrl("private/a.pdf", {
    method: "PUT",
    expiresIn: 60,
    now: 0,
  })
}

describe("local storage links", () => {
  it("use the media URL, then the public URL, then localhost", async () => {
    const urls = [
      await link({
        OPENMERS_MEDIA_URL: "https://m.example.test",
        OPENMERS_PUBLIC_URL: "https://s.example.test",
      }),
      await link({ OPENMERS_PUBLIC_URL: "https://s.example.test" }),
      await link({}),
    ].map((signed) => JSON.stringify(signed))
    expect(urls[0]).toContain("https://m.example.test/storage/")
    expect(urls[1]).toContain("https://s.example.test/storage/")
    expect(urls[2]).toContain("http://localhost:3111/storage/")
  })
})
