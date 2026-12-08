// SmsProvider port (15-bildirimler §1): a provider sends one rendered message and returns its id.
// The outbox row id is passed as the idempotency key.

export interface SmsMessage {
  to: string
  from: string
  text: string
  idempotencyKey: string
}

export interface SmsSendResult {
  providerId: string
}

export interface SmsProvider {
  send(message: SmsMessage): Promise<SmsSendResult>
}
