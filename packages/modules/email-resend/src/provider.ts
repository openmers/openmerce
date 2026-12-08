// Resend-compatible e-mail provider (15-bildirimler): one POST to `/emails` with plain `fetch`, so
// it runs unchanged on Node and Workers and also against a self-hosted compatible server. No SDK.
import type { EmailMessage, EmailProvider, EmailSendResult } from "@openmers/core"

/** Minimal fetch contract so tests can inject a fake (the global `fetch` matches it). */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type ResendEmailProviderOptions = {
  apiKey: string
  /** Hosted default is `https://api.resend.com`; a path prefix is kept. */
  baseUrl?: string
  fetch?: FetchLike
  /** Request timeout; defaults to 10 s. */
  timeoutMs?: number
}

const DEFAULT_BASE_URL = "https://api.resend.com"
const DEFAULT_TIMEOUT_MS = 10_000
const MAX_ERROR_MESSAGE_LENGTH = 200

/** Builds the provider; the base URL and key are validated once, at startup. */
export function createResendEmailProvider(options: ResendEmailProviderOptions): EmailProvider {
  const apiKey = options.apiKey.trim()
  if (!apiKey) throw new Error("resend: apiKey is required")
  const endpoint = emailsEndpoint(options.baseUrl ?? DEFAULT_BASE_URL)
  const doFetch: FetchLike = options.fetch ?? fetch
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  return {
    async send(message: EmailMessage): Promise<EmailSendResult> {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        const response = await doFetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": message.idempotencyKey,
          },
          body: JSON.stringify({
            from: message.from,
            to: message.to,
            subject: message.subject,
            html: message.html,
            text: message.text,
          }),
          // Workers rejects "error"; "manual" returns the 3xx, which fails below, so the key stays put.
          redirect: "manual",
          signal: controller.signal,
        })
        const text = await response.text()
        if (!response.ok) throw providerError(response.status, text, apiKey)
        const body = parseObject(text)
        const id = body?.id
        if (typeof id !== "string" || id.length === 0) {
          throw new Error(`resend: response has no message id (http ${response.status})`)
        }
        return { providerId: id }
      } finally {
        clearTimeout(timer)
      }
    },
  }
}

/** Keeps any path prefix, drops trailing slashes, and accepts only http(s). */
function emailsEndpoint(baseUrl: string): string {
  let url: URL
  try {
    url = new URL(baseUrl)
  } catch {
    throw new Error("resend: baseUrl must be a valid http(s) URL")
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("resend: baseUrl must be a valid http(s) URL")
  }
  const path = url.pathname.replace(/\/+$/, "")
  return `${url.origin}${path}/emails`
}

/** Non-2xx body `{statusCode, name, message}` becomes a short error; the key is never echoed. */
function providerError(status: number, body: string, apiKey: string): Error {
  const parsed = parseObject(body)
  const code = typeof parsed?.statusCode === "number" ? parsed.statusCode : status
  const name = typeof parsed?.name === "string" ? parsed.name : undefined
  const message = typeof parsed?.message === "string" ? parsed.message : undefined
  const label = name ? `${code} ${name}` : `${code}`
  const detail = message ? `: ${truncate(redact(message, apiKey))}` : ""
  return new Error(`resend: ${label}${detail}`)
}

function parseObject(text: string): Record<string, unknown> | undefined {
  try {
    const value = JSON.parse(text) as unknown
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined
  } catch {
    return undefined
  }
}

function redact(value: string, apiKey: string): string {
  return apiKey.length > 0 ? value.split(apiKey).join("[redacted]") : value
}

function truncate(value: string): string {
  return value.length > MAX_ERROR_MESSAGE_LENGTH
    ? `${value.slice(0, MAX_ERROR_MESSAGE_LENGTH)}...`
    : value
}
