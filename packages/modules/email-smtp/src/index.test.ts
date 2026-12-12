import type { EmailMessage } from "@openmers/core"
import type { SendMailOptions, SMTPTransportOptions } from "nodemailer"
import { describe, expect, it } from "vitest"
import { createSmtpEmailProvider, messageIdFor, type SmtpTransportFactory } from "./index"

const MESSAGE: EmailMessage = {
  to: "buyer@example.com",
  from: "Shop <no-reply@shop.example>",
  subject: "Order received",
  html: "<p>Thanks</p>",
  text: "Thanks",
  idempotencyKey: "evt_0000000001",
}

function capture(fail?: Error): {
  options: SMTPTransportOptions[]
  mail: SendMailOptions[]
  factory: SmtpTransportFactory
} {
  const options: SMTPTransportOptions[] = []
  const mail: SendMailOptions[] = []
  const factory: SmtpTransportFactory = (value) => {
    options.push(value)
    return {
      async sendMail(value2) {
        mail.push(value2)
        if (fail) throw fail
        return { messageId: "ignored" }
      },
    }
  }
  return { options, mail, factory }
}

describe("createSmtpEmailProvider", () => {
  it("builds STARTTLS options from an smtp:// url with percent-encoded credentials", () => {
    const { options, factory } = capture()
    createSmtpEmailProvider({
      url: "smtp://user%40name:p%40ss@mail.example.com:587",
      createTransport: factory,
    })
    expect(options[0]).toMatchObject({
      host: "mail.example.com",
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: "user@name", pass: "p@ss" },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
      tls: { rejectUnauthorized: true },
    })
  })

  it("uses implicit TLS for smtps://", () => {
    const { options, factory } = capture()
    createSmtpEmailProvider({
      url: "smtps://user:secret@mail.example.com:465",
      createTransport: factory,
    })
    expect(options[0]).toMatchObject({ secure: true, requireTLS: false, port: 465 })
  })

  it("allows cleartext only for loopback smtp:// hosts", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      const { options, factory } = capture()
      createSmtpEmailProvider({ url: `smtp://${host}:25`, createTransport: factory })
      expect(options[0]).toMatchObject({ requireTLS: false })
    }
  })

  it("rejects other schemes without echoing the value", () => {
    expect(() => createSmtpEmailProvider({ url: "https://user:secret@host" })).toThrow(
      "smtp url must use smtp:// or smtps://",
    )
    expect(() => createSmtpEmailProvider({ url: "not a url" })).toThrow("smtp url is invalid")
  })

  it("sends the message fields and keeps the Message-ID stable across retries", async () => {
    const { mail, factory } = capture()
    const provider = createSmtpEmailProvider({
      url: "smtp://user:secret@mail.example.com:587",
      createTransport: factory,
    })
    const first = await provider.send(MESSAGE)
    const second = await provider.send(MESSAGE)
    expect(mail[0]).toMatchObject({
      from: MESSAGE.from,
      to: { name: "", address: "buyer@example.com" },
      subject: MESSAGE.subject,
      html: MESSAGE.html,
      text: MESSAGE.text,
      disableFileAccess: true,
      disableUrlAccess: true,
    })
    expect(mail[0]?.messageId).toBe(first.providerId)
    expect(second.providerId).toBe(first.providerId)
    expect(first.providerId).toBe(messageIdFor(MESSAGE.idempotencyKey, MESSAGE.from))
    expect(first.providerId).toBe("<evt_0000000001@shop.example>")
    expect(mail[0]?.headers).toBeUndefined()
  })

  it("forwards custom headers such as List-Unsubscribe", async () => {
    const { mail, factory } = capture()
    const provider = createSmtpEmailProvider({
      url: "smtp://user:secret@mail.example.com:587",
      createTransport: factory,
    })
    const headers = {
      "List-Unsubscribe": "<https://shop.example/unsubscribe?token=t>",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    }
    await provider.send({ ...MESSAGE, headers })
    expect(mail[0]?.headers).toEqual(headers)
  })

  it("does not leak the url, user or password in a transport error", async () => {
    const url = "smtp://user:supersecret@mail.example.com:587"
    const { factory } = capture(new Error(`connect ${url} as user with supersecret failed`))
    const provider = createSmtpEmailProvider({ url, createTransport: factory })
    const error = await provider.send(MESSAGE).catch((value: unknown) => value)
    expect(error).toBeInstanceOf(Error)
    const message = (error as Error).message
    expect(message).not.toContain("supersecret")
    expect(message).not.toContain("user:")
    expect(message).not.toContain(url)
    expect(message).toContain("smtp send failed")
  })
})
