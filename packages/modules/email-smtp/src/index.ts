// SMTP e-mail provider (Node only): one message per outbox row, a stable Message-ID for retries.

import type { EmailMessage, EmailProvider, EmailSendResult } from "@openmers/core"
import { createTransport, type SendMailOptions, type SMTPTransportOptions } from "nodemailer"
import { readSmtpUrl } from "./options"

const TIMEOUT_MS = 10_000

type SendMailResult = { messageId?: string }

/** Minimal transport surface; the real transporter and test doubles both satisfy it. */
export type SmtpTransportLike = {
  sendMail(options: SendMailOptions): Promise<SendMailResult>
}

export type SmtpTransportFactory = (options: SMTPTransportOptions) => SmtpTransportLike

export type SmtpEmailOptions = {
  /** `smtp://user:pass@host:587` or `smtps://user:pass@host:465`; credentials may be percent-encoded. */
  url: string
  createTransport?: SmtpTransportFactory
}

function transportOptions(url: string): { options: SMTPTransportOptions; secrets: string[] } {
  const parsed = readSmtpUrl(url)
  const options: SMTPTransportOptions = {
    host: parsed.host,
    port: parsed.port,
    secure: parsed.secure,
    requireTLS: parsed.requireTLS,
    tls: { rejectUnauthorized: true },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  }
  if (parsed.auth) options.auth = parsed.auth
  return { options, secrets: parsed.secrets }
}

function senderDomain(from: string): string {
  const match = /@([^@\s>]+)\s*>?\s*$/.exec(from)
  const domain = match?.[1]?.toLowerCase().replace(/[^a-z0-9.-]/g, "")
  return domain || "localhost"
}

/** Stable across retries for the same outbox id, unique per sender domain. */
export function messageIdFor(idempotencyKey: string, from: string): string {
  const local = idempotencyKey
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
  return `<${local || "notify"}@${senderDomain(from)}>`
}

/** Keeps the transport error useful while dropping the URL, user and password from it. */
function sendFailure(error: unknown, secrets: readonly string[]): Error {
  let message = error instanceof Error ? error.message : String(error)
  for (const secret of secrets) {
    message = message.split(secret).join("[redacted]")
  }
  message = message.replace(/smtps?:\/\/[^\s"']+/gi, "[redacted]")
  return new Error(`smtp send failed: ${message.slice(0, 300)}`)
}

export function createSmtpEmailProvider({
  url,
  createTransport: factory = (options) => createTransport(options),
}: SmtpEmailOptions): EmailProvider {
  const { options, secrets } = transportOptions(url)
  const transport = factory(options)
  return {
    async send(message: EmailMessage): Promise<EmailSendResult> {
      const messageId = messageIdFor(message.idempotencyKey, message.from)
      const mail: SendMailOptions = {
        from: message.from,
        // Address object: a comma in the value can never turn into a second recipient.
        to: { name: "", address: message.to },
        subject: message.subject,
        html: message.html,
        text: message.text,
        messageId,
        disableFileAccess: true,
        disableUrlAccess: true,
      }
      if (message.headers) mail.headers = { ...message.headers }
      try {
        await transport.sendMail(mail)
      } catch (error) {
        throw sendFailure(error, secrets)
      }
      return { providerId: messageId }
    },
  }
}
