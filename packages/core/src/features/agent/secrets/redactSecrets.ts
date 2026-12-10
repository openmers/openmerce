const PATTERNS: readonly RegExp[] = [
  /\bsk[-_][A-Za-z0-9_-]{16,}/g,
  /\bomk_[a-z]+_[A-Za-z0-9_-]{16,}/g, // our machine API keys
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  /\b[A-Za-z0-9+/]{43}=/g, // base64 of 32 bytes, e.g. a KEK
  /\b(?:api[_-]?key|secret|token|password)\s*[:=]\s*\S+/gi,
]

/** Replaces secret-looking substrings so tool output never carries them. */
export function redactSecrets(text: string): string {
  return PATTERNS.reduce((out, pattern) => out.replace(pattern, "[redacted]"), text)
}
