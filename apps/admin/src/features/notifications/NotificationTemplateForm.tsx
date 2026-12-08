import {
  Alert,
  Button,
  Heading,
  Hint,
  Input,
  Label,
  prompt,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Textarea,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import {
  NOTIFICATION_LABELS,
  NOTIFICATION_LANGS,
  type NotificationLang,
  type NotificationType,
  type TemplateDraft,
} from "./notificationTypes"
import { TestSendResult } from "./TestSendResult"

/** Language tabs, editable subject/HTML, variables, sandboxed preview, save/reset/test-send. */
export function NotificationTemplateForm({
  type,
  onBack,
  views,
  variables,
}: {
  type: NotificationType
  onBack: () => void
  views: Record<NotificationLang, TemplateDraft>
  variables: Record<NotificationLang, string[]>
}) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canWrite = can("settings:write")
  const [lang, setLang] = useState<NotificationLang>("en")
  // Edits are kept per language, so switching tabs never drops an unsaved template.
  const [drafts, setDrafts] = useState<Partial<Record<NotificationLang, TemplateDraft>>>({})

  const draftFor = (value: NotificationLang) => drafts[value] ?? views[value]

  function patch(value: NotificationLang, next: Partial<TemplateDraft>) {
    setDrafts((previous) => ({ ...previous, [value]: { ...draftFor(value), ...next } }))
  }

  const invalidate = (value: NotificationLang) => {
    void queryClient.invalidateQueries({ queryKey: orpc.admin.notifications.list.key() })
    void queryClient.invalidateQueries({
      queryKey: orpc.admin.notifications.templates.get.key({ input: { type, lang: value } }),
    })
  }

  const save = useMutation({
    mutationFn: (value: NotificationLang) =>
      api.admin.notifications.templates.save({ type, lang: value, ...draftFor(value) }),
    onSuccess: (_result, value) => {
      setDrafts((previous) => ({ ...previous, [value]: undefined }))
      invalidate(value)
      toast.success("Template saved")
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  const reset = useMutation({
    mutationFn: (value: NotificationLang) =>
      api.admin.notifications.templates.reset({ type, lang: value }),
    onSuccess: (_result, value) => {
      setDrafts((previous) => ({ ...previous, [value]: undefined }))
      invalidate(value)
      toast.success("Template reset to default")
    },
    onError: (error) => toast.error(toApiError(error).message),
  })

  const preview = useMutation({
    mutationFn: (value: NotificationLang) =>
      api.admin.notifications.preview({ type, lang: value, ...draftFor(value) }),
  })

  const testSend = useMutation({
    mutationFn: (value: NotificationLang) =>
      api.admin.notifications.testSend({ type, lang: value, ...draftFor(value) }),
  })

  async function confirmReset() {
    const confirmed = await prompt({
      title: "Reset template",
      description: `Reset the ${lang.toUpperCase()} template for ${NOTIFICATION_LABELS[type]} to its built-in default?`,
      confirmText: "Reset",
    })
    if (confirmed) reset.mutate(lang)
  }

  async function back() {
    const confirmed =
      !Object.values(drafts).some(Boolean) ||
      (await prompt({
        title: "Discard changes",
        description: "This template has unsaved changes.",
        confirmText: "Discard",
      }))
    if (confirmed) onBack()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (canWrite && !save.isPending) save.mutate(lang)
  }

  const previewData = preview.variables === lang ? preview.data : undefined
  const testData = testSend.variables === lang ? testSend.data : undefined

  return (
    <form className="flex max-w-2xl flex-col gap-3" onSubmit={submit} noValidate>
      <div className="flex items-center gap-2">
        <Heading level="h3">Edit {NOTIFICATION_LABELS[type]}</Heading>
        <Button
          type="button"
          size="small"
          variant="secondary"
          className="ml-auto"
          onClick={() => void back()}
        >
          Back
        </Button>
      </div>

      <Tabs value={lang} onValueChange={(value) => setLang(value as NotificationLang)}>
        <TabsList aria-label="Template language">
          {NOTIFICATION_LANGS.map((value) => (
            <TabsTrigger key={value} value={value}>
              {value.toUpperCase()}
            </TabsTrigger>
          ))}
        </TabsList>
        {NOTIFICATION_LANGS.map((value) => (
          <TabsContent key={value} value={value} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`subject-${value}`}>Subject ({value.toUpperCase()})</Label>
              <Input
                id={`subject-${value}`}
                value={draftFor(value).subject}
                disabled={!canWrite}
                onChange={(event) => patch(value, { subject: event.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`html-${value}`}>HTML ({value.toUpperCase()})</Label>
              <Textarea
                id={`html-${value}`}
                className="min-h-64 font-mono text-sm"
                value={draftFor(value).html}
                disabled={!canWrite}
                onChange={(event) => patch(value, { html: event.target.value })}
              />
            </div>
          </TabsContent>
        ))}
      </Tabs>

      <div className="flex flex-col gap-1">
        <Text size="small" weight="plus">
          Available variables
        </Text>
        <div className="flex flex-wrap gap-1">
          {variables[lang].map((name) => (
            <Text key={name} size="small" className="font-mono">
              {`{{${name}}}`}
            </Text>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="small"
          isLoading={preview.isPending}
          onClick={() => preview.mutate(lang)}
        >
          Preview
        </Button>
        {canWrite ? (
          <>
            <Button type="submit" size="small" isLoading={save.isPending}>
              Save
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="small"
              isLoading={reset.isPending}
              onClick={() => void confirmReset()}
            >
              Reset to default
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="small"
              isLoading={testSend.isPending}
              onClick={() => testSend.mutate(lang)}
            >
              Send test to me
            </Button>
          </>
        ) : (
          <Hint>You have read-only access to notification templates.</Hint>
        )}
      </div>

      {[save, preview, testSend].map(({ error, variables: failed }, index) =>
        error && failed === lang ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed list of three actions
          <Alert key={index} variant="error">
            {toApiError(error).message}
          </Alert>
        ) : null,
      )}
      {testData ? <TestSendResult status={testData.status} error={testData.error} /> : null}

      {previewData ? (
        <div className="flex flex-col gap-2">
          <Text size="small" weight="plus">
            Preview subject: {previewData.subject}
          </Text>
          <iframe
            title="Template preview"
            sandbox=""
            srcDoc={previewData.html}
            className="min-h-64 w-full rounded-lg border bg-background"
          />
        </div>
      ) : null}
    </form>
  )
}
