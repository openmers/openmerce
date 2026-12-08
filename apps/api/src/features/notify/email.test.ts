import { describe, expect, it } from "vitest"
import { NotifyConfigError, notifyDeliveryOptionsFromEnv } from "./email"

describe("notify delivery options from env", () => {
  it("configures no provider when neither key nor from is set", () => {
    const options = notifyDeliveryOptionsFromEnv({})
    expect(options.email).toBeUndefined()
    expect(options.from).toBeUndefined()
  })

  it("treats blank values as unset", () => {
    const options = notifyDeliveryOptionsFromEnv({
      OPENMERS_EMAIL_API_KEY: "  ",
      OPENMERS_EMAIL_FROM: "",
    })
    expect(options.email).toBeUndefined()
  })

  it("fails naming OPENMERS_EMAIL_FROM when only the key is set", () => {
    let error: unknown
    try {
      notifyDeliveryOptionsFromEnv({ OPENMERS_EMAIL_API_KEY: "re_secret_value" })
    } catch (value) {
      error = value
    }
    expect(error).toBeInstanceOf(NotifyConfigError)
    const message = (error as Error).message
    expect(message).toContain("OPENMERS_EMAIL_FROM")
    expect(message).not.toContain("re_secret_value")
  })

  it("fails naming OPENMERS_EMAIL_API_KEY when only the sender is set", () => {
    let error: unknown
    try {
      notifyDeliveryOptionsFromEnv({ OPENMERS_EMAIL_FROM: "shop@example.test" })
    } catch (value) {
      error = value
    }
    expect(error).toBeInstanceOf(NotifyConfigError)
    const message = (error as Error).message
    expect(message).toContain("OPENMERS_EMAIL_API_KEY")
    expect(message).not.toContain("shop@example.test")
  })

  it("returns a provider and the sender when both are set", () => {
    const options = notifyDeliveryOptionsFromEnv({
      OPENMERS_EMAIL_API_KEY: "re_test_key",
      OPENMERS_EMAIL_FROM: "shop@example.test",
    })
    expect(options.from).toBe("shop@example.test")
    expect(typeof options.email?.send).toBe("function")
  })

  it("accepts a self-hosted http URL with a trailing slash", () => {
    const options = notifyDeliveryOptionsFromEnv({
      OPENMERS_EMAIL_API_KEY: "re_test_key",
      OPENMERS_EMAIL_API_URL: "http://127.0.0.1:8080/api/",
      OPENMERS_EMAIL_FROM: "shop@example.test",
    })
    expect(options.email).toBeDefined()
  })

  it("fails naming OPENMERS_EMAIL_API_URL for an invalid URL without echoing it", () => {
    for (const bad of ["not a url", "ftp://mail.example"]) {
      let error: unknown
      try {
        notifyDeliveryOptionsFromEnv({
          OPENMERS_EMAIL_API_KEY: "re_test_key",
          OPENMERS_EMAIL_API_URL: bad,
          OPENMERS_EMAIL_FROM: "shop@example.test",
        })
      } catch (value) {
        error = value
      }
      expect(error).toBeInstanceOf(NotifyConfigError)
      const message = (error as Error).message
      expect(message).toContain("OPENMERS_EMAIL_API_URL")
      expect(message).not.toContain(bad)
    }
  })
})
