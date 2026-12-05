import type { SecretRef } from "../../secrets"

export const WEBHOOK_SECRET_KEY = "webhook.secret"

/** Vault address of one installation's signing secret (catalog 01 `app_installations`). */
export function webhookSecretRef(instanceId: number): SecretRef {
  return { scope: "app_installation", scopeId: instanceId, key: WEBHOOK_SECRET_KEY }
}

function base64url(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

/** `whsec_` + 32 random bytes, base64url; shown once, stored only in the vault. */
export function newWebhookSecret(): string {
  return `whsec_${base64url(crypto.getRandomValues(new Uint8Array(32)))}`
}
