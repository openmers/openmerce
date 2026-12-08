import { Alert, Skeleton } from "@openmers/ui"
import { useQuery } from "@tanstack/react-query"
import { orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { NotificationTemplateForm } from "./NotificationTemplateForm"
import type { NotificationLang, NotificationType, TemplateDraft } from "./notificationTypes"

/** Loads both language templates, then hands the editable form the effective content. */
export function NotificationTemplateEditor({
  type,
  onBack,
}: {
  type: NotificationType
  onBack: () => void
}) {
  const en = useQuery(
    orpc.admin.notifications.templates.get.queryOptions({ input: { type, lang: "en" } }),
  )
  const tr = useQuery(
    orpc.admin.notifications.templates.get.queryOptions({ input: { type, lang: "tr" } }),
  )

  if (en.error) return <Alert variant="error">{toApiError(en.error).message}</Alert>
  if (tr.error) return <Alert variant="error">{toApiError(tr.error).message}</Alert>
  if (!en.data || !tr.data) return <Skeleton className="h-48 w-full" />

  const views: Record<NotificationLang, TemplateDraft> = {
    en: { subject: en.data.subject, html: en.data.html },
    tr: { subject: tr.data.subject, html: tr.data.html },
  }
  const variables: Record<NotificationLang, string[]> = {
    en: en.data.variables,
    tr: tr.data.variables,
  }

  return (
    <NotificationTemplateForm type={type} onBack={onBack} views={views} variables={variables} />
  )
}
