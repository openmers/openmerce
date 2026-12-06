import { describe, expect, it } from "vitest"
import { EnvError, readEnv } from "./env"

const SECRET = "x".repeat(32)

describe("readEnv", () => {
  it("treats empty values as unset, so a copied .env.example starts", () => {
    const env = readEnv({
      OPENMERS_DB: "data/dev.sqlite",
      OPENMERS_AUTH_SECRET: SECRET,
      OPENMERS_KEK: "",
      OPENMERS_PUBLIC_URL: "",
      OPENMERS_LLM_MODEL: "",
      OPENMERS_STORAGE: "",
    })
    expect(env.OPENMERS_KEK).toBeUndefined()
    expect(env.OPENMERS_PUBLIC_URL).toBeUndefined()
    expect(env.OPENMERS_STORAGE).toBe("local")
  })

  it("still rejects a missing required value", () => {
    expect(() => readEnv({ OPENMERS_DB: "x", OPENMERS_AUTH_SECRET: "" })).toThrow(EnvError)
  })

  it("leaves the static site directories disabled unless set", () => {
    const env = readEnv({
      OPENMERS_DB: "data/dev.sqlite",
      OPENMERS_AUTH_SECRET: SECRET,
      OPENMERS_ADMIN_DIR: "",
      OPENMERS_STOREFRONT_DIR: "",
    })
    expect(env.OPENMERS_ADMIN_DIR).toBeUndefined()
    expect(env.OPENMERS_STOREFRONT_DIR).toBeUndefined()
  })

  it("reads the admin and storefront build directories", () => {
    const env = readEnv({
      OPENMERS_DB: "data/dev.sqlite",
      OPENMERS_AUTH_SECRET: SECRET,
      OPENMERS_ADMIN_DIR: "/app/admin",
      OPENMERS_STOREFRONT_DIR: "/app/storefront",
    })
    expect(env.OPENMERS_ADMIN_DIR).toBe("/app/admin")
    expect(env.OPENMERS_STOREFRONT_DIR).toBe("/app/storefront")
  })
})
