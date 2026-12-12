import { deleteBackInStockByEmail } from "../../backInStock"
import type { CustomersCtx } from "../types"
import {
  currentConsent,
  customerIdByEmail,
  recordConsent,
  tryNormalizeEmail,
} from "./recordConsent"

// Signed one-click unsubscribe (02-ticaret §24.8): the token carries purpose + normalized address and
// an HMAC-SHA-256 under a key derived from the auth secret. It does not expire: an old mail's link
// must keep working. Web Crypto only (Workers and Node).

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const PURPOSE = "marketing"

export type UnsubscribeSigner = {
  sign(email: string): Promise<string>
  /** The normalized address when the signature holds, else `null`. */
  verify(token: string): Promise<string | null>
}

function b64url(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

function fromB64url(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null
  try {
    return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
      c.charCodeAt(0),
    )
  } catch {
    return null
  }
}

export function createUnsubscribeSigner(secret: string): UnsubscribeSigner {
  if (secret.length === 0) throw new RangeError("secret cannot be empty")
  const key = crypto.subtle.importKey(
    "raw",
    encoder.encode(`unsubscribe:${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  )
  return {
    async sign(email) {
      const normalized = tryNormalizeEmail(email)
      if (!normalized) throw new RangeError("invalid email")
      const payload = b64url(encoder.encode(`${PURPOSE}\n${normalized}`))
      const sig = await crypto.subtle.sign("HMAC", await key, encoder.encode(payload))
      return `${payload}.${b64url(new Uint8Array(sig))}`
    },
    async verify(token) {
      const [payload, sigPart, extra] = token.split(".")
      if (!payload || !sigPart || extra !== undefined) return null
      const sig = fromB64url(sigPart)
      const body = fromB64url(payload)
      if (!sig || !body) return null
      // constant-time comparison inside Web Crypto `verify`
      if (!(await crypto.subtle.verify("HMAC", await key, sig, encoder.encode(payload)))) {
        return null
      }
      const [purpose, email] = decoder.decode(body).split("\n")
      return purpose === PURPOSE && email ? email : null
    },
  }
}

/** Link for marketing mail footers; the storefront page posts the token to the shop API. */
export async function unsubscribeLink(
  signer: UnsubscribeSigner,
  baseUrl: string,
  email: string,
): Promise<string> {
  const url = new URL("/unsubscribe", baseUrl)
  url.searchParams.set("token", await signer.sign(email))
  return url.toString()
}

/** Footer link plus the header value a mail provider may attach. */
export type MarketingUnsubscribe = {
  /** Absolute storefront URL to put in the mail footer. */
  link: string
  /** `List-Unsubscribe` value; only forward it when the provider can send custom headers. */
  headers: Readonly<Record<string, string>>
}

/**
 * Marketing mail footers: the signed link and its `List-Unsubscribe` value, for callers outside
 * notify. Built-in marketing notification types get their footer and one-click headers from the
 * notify delivery handler instead.
 */
export async function marketingUnsubscribe(
  signer: UnsubscribeSigner,
  baseUrl: string,
  email: string,
): Promise<MarketingUnsubscribe> {
  const link = await unsubscribeLink(signer, baseUrl, email)
  return { link, headers: { "List-Unsubscribe": `<${link}>` } }
}

/**
 * Applies an unsubscribe token: deletes the address's back-in-stock subscriptions in the channel (also
 * guest ones) and records `withdrawn` (source `unsubscribe`) unless the latest consent is already
 * withdrawn. Bad tokens and unknown addresses do nothing; the caller answers the same in every case so
 * the response never reveals whether an account exists.
 */
export async function unsubscribe(
  ctx: CustomersCtx,
  signer: UnsubscribeSigner,
  token: string,
  channelId: number,
): Promise<void> {
  const email = await signer.verify(token)
  if (!email) return
  await deleteBackInStockByEmail(ctx.platform, channelId, email)
  const customerId = await customerIdByEmail(ctx.platform, email)
  if (customerId === null) return
  const current = await currentConsent(ctx.platform, email)
  if (current && !current.granted) return
  await recordConsent(ctx, { customerId, granted: false, source: "unsubscribe" })
}
