// `export_ready` notification (05-ticaret/16-raporlama.md section 5): a queued CSV export finished
// and the requesting admin gets a short-lived download link. The link is signed at delivery time from
// the stored object key, never written to the outbox payload or `notification_log`.
import { z } from "zod"
import type { NotificationTypeDefinition } from "./registry"

/** A download link stays valid as long as the export object lives. */
export const EXPORT_LINK_TTL_SECONDS = 86_400

export const exportReadyDataSchema = z.object({
  filename: z.string(),
  rows: z.number().int().nonnegative(),
  truncated: z.boolean(),
  scope: z.string(),
  objectKey: z.string(),
  url: z.string().optional(),
})

export type ExportReadyData = z.infer<typeof exportReadyDataSchema>

/** The stored object key of a parsed `export_ready` payload; `null` when it is not one. */
export function exportObjectKeyOf(data: unknown): string | null {
  if (typeof data !== "object" || data === null) return null
  const key = (data as { objectKey?: unknown }).objectKey
  return typeof key === "string" && key.length > 0 ? key : null
}

const en = {
  subject: "Your {{ filename }} export is ready",
  html:
    "<p>Your export <strong>{{ filename }}</strong> is ready ({{ rows }} rows).</p>" +
    "{{#if truncated}}<p>Only the first {{ rows }} rows are included; narrow the range for a " +
    "complete file.</p>{{/if}}" +
    '{{#if url}}<p><a href="{{ url }}">Download the CSV</a> (valid for 24 hours).</p>{{/if}}' +
    "<p>Scope: {{ scope }}</p>",
  text:
    "Your export {{ filename }} is ready ({{ rows }} rows).\n" +
    "{{#if truncated}}Only the first {{ rows }} rows are included; narrow the range for a complete file.\n{{/if}}" +
    "{{#if url}}Download the CSV (valid for 24 hours): {{ url }}\n{{/if}}" +
    "Scope: {{ scope }}\n",
}

const tr = {
  subject: "{{ filename }} dışa aktarımınız hazır",
  html:
    "<p><strong>{{ filename }}</strong> dışa aktarımınız hazır ({{ rows }} satır).</p>" +
    "{{#if truncated}}<p>Yalnızca ilk {{ rows }} satır eklenmiştir; tam dosya için aralığı " +
    "daraltın.</p>{{/if}}" +
    '{{#if url}}<p><a href="{{ url }}">CSV dosyasını indirin</a> (24 saat geçerli).</p>{{/if}}' +
    "<p>Kapsam: {{ scope }}</p>",
  text:
    "{{ filename }} dışa aktarımınız hazır ({{ rows }} satır).\n" +
    "{{#if truncated}}Yalnızca ilk {{ rows }} satır eklenmiştir; tam dosya için aralığı daraltın.\n{{/if}}" +
    "{{#if url}}CSV dosyasını indirin (24 saat geçerli): {{ url }}\n{{/if}}" +
    "Kapsam: {{ scope }}\n",
}

/** Data used by admin previews and test sends; satisfies `exportReadyDataSchema`. */
export const exportReadySample: ExportReadyData = {
  filename: "orders-2026-01-01_2026-01-31.csv",
  rows: 120,
  truncated: false,
  scope: "channel main",
  objectKey: "private/exports/sample.csv",
  url: "https://example.com/storage/private/exports/sample.csv",
}

export const exportReadyType = {
  code: "export_ready",
  channels: ["email"] as const,
  dataSchema: exportReadyDataSchema,
  defaultTemplates: { en, tr },
  sample: exportReadySample,
} satisfies NotificationTypeDefinition
