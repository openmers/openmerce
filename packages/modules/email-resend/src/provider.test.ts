import { describe, expect, it } from "vitest"
import { createResendEmailProvider, type FetchLike } from "./provider"

const MESSAGE = {
  to: "buyer@example.test",
  from: "shop@example.test",
  subject: "Siparişiniz alındı",
  html: "<p>Teşekkürler</p>",
  text: "Teşekkürler",
  idempotencyKey: "outbox_123",
}

type Call = { url: string; init: RequestInit }

function at<T>(items: T[], index: number): T {
  const value = items[index]
  if (value === undefined) throw new Error(`missing item ${index}`)
  return value
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status })
}

function recorder(respond: () => Response | Promise<Response>): {
  fetch: FetchLike
  calls: Call[]
} {
  const calls: Call[] = []
  const fetch: FetchLike = async (url, init = {}) => {
    calls.push({ url, init })
    return await respond()
  }
  return { fetch, calls }
}

describe("resend email provider", () => {
  it("posts the rendered message to /emails with auth, content type and idempotency headers", async () => {
    const { fetch, calls } = recorder(() => json({ id: "msg_1" }))
    const provider = createResendEmailProvider({
      apiKey: "re_test_key",
      baseUrl: "https://mail.example/api/",
      fetch,
    })

    await expect(provider.send(MESSAGE)).resolves.toEqual({ providerId: "msg_1" })

    const call = at(calls, 0)
    expect(call.url).toBe("https://mail.example/api/emails")
    expect(call.init.method).toBe("POST")
    expect(call.init.redirect).toBe("manual")
    const headers = call.init.headers as Record<string, string>
    expect(headers.Authorization).toBe("Bearer re_test_key")
    expect(headers["Content-Type"]).toBe("application/json")
    expect(headers["Idempotency-Key"]).toBe("outbox_123")
    expect(JSON.parse(String(call.init.body))).toEqual({
      from: MESSAGE.from,
      to: MESSAGE.to,
      subject: MESSAGE.subject,
      html: MESSAGE.html,
      text: MESSAGE.text,
    })
  })

  it("defaults to the hosted API and keeps plain http for self-hosted servers", async () => {
    const hosted = recorder(() => json({ id: "msg_2" }))
    await createResendEmailProvider({ apiKey: "k", fetch: hosted.fetch }).send(MESSAGE)
    expect(at(hosted.calls, 0).url).toBe("https://api.resend.com/emails")

    const local = recorder(() => json({ id: "msg_3" }))
    await createResendEmailProvider({
      apiKey: "k",
      baseUrl: "http://127.0.0.1:8080/",
      fetch: local.fetch,
    }).send(MESSAGE)
    expect(at(local.calls, 0).url).toBe("http://127.0.0.1:8080/emails")
  })

  it("turns a non-2xx body into an error with the status, name and a short message", async () => {
    const { fetch } = recorder(() =>
      json({ statusCode: 422, name: "validation_error", message: "from is invalid" }, 422),
    )
    const provider = createResendEmailProvider({ apiKey: "k", fetch })

    await expect(provider.send(MESSAGE)).rejects.toThrow(
      /^resend: 422 validation_error: from is invalid$/,
    )
  })

  it("never includes the API key in an error, even when the provider echoes it", async () => {
    const key = "re_secret_value"
    const { fetch } = recorder(() =>
      json({ statusCode: 401, name: "unauthorized", message: `invalid key ${key}` }, 401),
    )
    const provider = createResendEmailProvider({ apiKey: key, fetch })

    const error = await provider.send(MESSAGE).catch((value: unknown) => value)
    expect(error).toBeInstanceOf(Error)
    const message = (error as Error).message
    expect(message).not.toContain(key)
    expect(message).toContain("[redacted]")
  })

  it("truncates a long provider message", async () => {
    const long = "x".repeat(500)
    const { fetch } = recorder(() =>
      json({ statusCode: 500, name: "server_error", message: long }, 500),
    )
    const provider = createResendEmailProvider({ apiKey: "k", fetch })

    const error = await provider.send(MESSAGE).catch((value: unknown) => value)
    expect((error as Error).message.length).toBeLessThan(260)
  })

  it("rejects a 2xx response without a string id", async () => {
    for (const body of [{}, { id: 42 }, { id: "" }]) {
      const { fetch } = recorder(() => json(body))
      const provider = createResendEmailProvider({ apiKey: "k", fetch })
      await expect(provider.send(MESSAGE)).rejects.toThrow(/no message id/)
    }
  })

  it("rejects a base URL that is not http(s)", () => {
    expect(() => createResendEmailProvider({ apiKey: "k", baseUrl: "ftp://mail.example" })).toThrow(
      /http\(s\)/,
    )
    expect(() => createResendEmailProvider({ apiKey: "k", baseUrl: "not a url" })).toThrow(
      /http\(s\)/,
    )
  })

  it("aborts a request that exceeds the timeout", async () => {
    const fetch: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))
      })
    const provider = createResendEmailProvider({ apiKey: "k", fetch, timeoutMs: 5 })

    await expect(provider.send(MESSAGE)).rejects.toThrow()
  })
})
