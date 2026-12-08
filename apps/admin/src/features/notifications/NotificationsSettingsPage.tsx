import {
  Alert,
  Badge,
  Button,
  Container,
  Heading,
  PromptHost,
  Skeleton,
  Switch,
  Text,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { NotificationTemplateEditor } from "./NotificationTemplateEditor"
import {
  isTypeLocked,
  NOTIFICATION_LABELS,
  NOTIFICATION_TYPE_ORDER,
  type NotificationType,
} from "./notificationTypes"

/** Settings → Notifications: enable/disable types and edit per-language e-mail templates. */
export function NotificationsSettingsPage() {
  const [selected, setSelected] = useState<NotificationType | null>(null)
  return (
    <Container className="flex flex-col gap-4">
      <PromptHost />
      <Heading level="h2">Notifications</Heading>
      {selected ? (
        <NotificationTemplateEditor type={selected} onBack={() => setSelected(null)} />
      ) : (
        <NotificationTypeList onEdit={setSelected} />
      )}
    </Container>
  )
}

function NotificationTypeList({ onEdit }: { onEdit: (type: NotificationType) => void }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canWrite = can("settings:write")
  const query = useQuery(orpc.admin.notifications.list.queryOptions())
  const update = useMutation({
    mutationFn: (input: { type: NotificationType; enabled: boolean }) =>
      api.admin.notifications.settings.update(input),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: orpc.admin.notifications.list.key() }),
    onError: (error) => toast.error(toApiError(error).message),
  })

  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />

  return (
    <div className="flex max-w-2xl flex-col gap-3">
      {query.data.emailConfigured ? null : (
        <Alert variant="warning">
          No e-mail provider is configured, so notifications are not delivered. Templates can still
          be edited.
        </Alert>
      )}
      {NOTIFICATION_TYPE_ORDER.map((type) => {
        const rows = query.data.items.filter((item) => item.type === type)
        const enabled = rows[0]?.enabled ?? true
        const locked = isTypeLocked(type)
        return (
          <div key={type} className="flex items-center gap-3 rounded-lg border bg-card p-4">
            <div className="flex min-w-0 flex-col gap-1">
              <Text weight="plus">{NOTIFICATION_LABELS[type]}</Text>
              <div className="flex flex-wrap gap-1">
                {rows.map((item) =>
                  item.templateStored ? (
                    <Badge key={item.lang} size="2xsmall" color="green">
                      {item.lang.toUpperCase()} customized
                    </Badge>
                  ) : (
                    <Badge key={item.lang} size="2xsmall">
                      {item.lang.toUpperCase()} default
                    </Badge>
                  ),
                )}
              </div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Switch
                aria-label={`Enable ${NOTIFICATION_LABELS[type]}`}
                checked={locked || enabled}
                disabled={locked || !canWrite || update.isPending}
                onCheckedChange={(checked) => update.mutate({ type, enabled: checked })}
              />
              <Text size="small">{locked ? "Always on" : enabled ? "Enabled" : "Disabled"}</Text>
              {canWrite ? (
                <Button
                  size="small"
                  variant="secondary"
                  aria-label={`Edit ${NOTIFICATION_LABELS[type]}`}
                  onClick={() => onEdit(type)}
                >
                  Edit
                </Button>
              ) : null}
            </div>
          </div>
        )
      })}
    </div>
  )
}
