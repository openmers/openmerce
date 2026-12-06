import { makeSignature } from "better-auth/crypto"
import type { CustomerAuth } from "./customerAuth"

/**
 * Redeems a checkout handoff code into the WebView's `om_s` session (08-kimlik-dogrulama §5).
 * The session row is created by Better Auth; the cookie value is signed with Better Auth's own
 * `makeSignature`, so the normal session lookup verifies it. Nothing is invented here, but Better
 * Auth exposes no public "create a session for this user" call yet: replace this the day it does.
 */
export async function startCustomerSession(
  auth: CustomerAuth,
  userId: number,
  https: boolean,
  resHeaders: Headers | undefined,
): Promise<boolean> {
  const context = await auth.$context
  const session = await context.internalAdapter.createSession(String(userId), false)
  if (!session) return false

  const { name, attributes } = context.authCookies.sessionToken
  const value = `${session.token}.${await makeSignature(session.token, context.secret)}`
  const parts = [`${name}=${value}`, `Path=${attributes.path ?? "/"}`]
  if (attributes.httpOnly) parts.push("HttpOnly")
  if (attributes.sameSite) parts.push(`SameSite=${attributes.sameSite}`)
  if (attributes.maxAge) parts.push(`Max-Age=${attributes.maxAge}`)
  if (https) parts.push("Secure")
  resHeaders?.append("set-cookie", parts.join("; "))
  return true
}
