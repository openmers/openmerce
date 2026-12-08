// Mask an email address or phone number for `notification_log`. The result never includes the
// full input (15-bildirimler §8: personal data is masked).

const FALLBACK = "***"

function maskEmail(value: string): string {
  const trimmed = value.trim()
  const at = trimmed.lastIndexOf("@")
  if (at <= 0 || at === trimmed.length - 1) return FALLBACK
  const local = trimmed.slice(0, at)
  const domain = trimmed.slice(at + 1)
  const masked = `${local.slice(0, 1)}***@${domain}`
  return masked === trimmed ? FALLBACK : masked
}

function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, "")
  if (digits.length === 0) return FALLBACK
  const tail = digits.slice(-2)
  return `${FALLBACK}${tail}`
}

export function maskRecipient(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length === 0) return FALLBACK
  if (trimmed.includes("@")) return maskEmail(trimmed)
  return maskPhone(trimmed)
}
