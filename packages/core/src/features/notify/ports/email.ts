// EmailProvider port (15-bildirimler §1): a provider sends one rendered message and returns its id.
// The outbox row id is passed as the idempotency key.

export interface EmailMessage {
  to: string
  from: string
  subject: string
  html: string
  text: string
  idempotencyKey: string
  /** Extra mail headers (e.g. `List-Unsubscribe`); providers that cannot carry them may drop them. */
  headers?: Readonly<Record<string, string>>
}

export interface EmailSendResult {
  providerId: string
}

export interface EmailProvider {
  send(message: EmailMessage): Promise<EmailSendResult>
}
