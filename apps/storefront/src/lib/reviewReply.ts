export type ReviewReplyModel = { body: string; dateText: string }

type ApiReply = { body: string; repliedAt: number }

/** Formats the store reply for rendering; keeps the reply absent when the API sends none. */
export function toReplyModel(
  reply: ApiReply | null | undefined,
  formatDate: (ms: number) => string,
): ReviewReplyModel | null {
  return reply ? { body: reply.body, dateText: formatDate(reply.repliedAt) } : null
}
