import {
  Alert,
  Button,
  Container,
  Hint,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@openmers/ui"
import { type FormEvent, type ReactNode, useState } from "react"
import { type ChannelOption, ChannelsField } from "../channels/ChannelsField"
import { renderMarkdown } from "./markdown"
import type { PageErrors, PageFormValues, PageStatus, PageTranslationValues } from "./pagesForm"

/** Controlled page fields; the caller validates against the mirrored contract rules. */
export function PageForm({
  mode,
  values,
  errors,
  canSave,
  pending,
  channels,
  channelIds,
  onChange,
  onChannelChange,
  onSubmit,
  children,
}: {
  mode: "create" | "edit"
  values: PageFormValues
  errors: PageErrors
  canSave: boolean
  pending: boolean
  /** `undefined` when the admin cannot list channels; the section is then hidden. */
  channels?: ChannelOption[]
  channelIds: string[]
  onChange: (values: PageFormValues) => void
  onChannelChange: (channelIds: string[]) => void
  onSubmit: () => void
  children?: ReactNode
}) {
  const [preview, setPreview] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  function rename(index: number, patch: Partial<PageTranslationValues>) {
    onChange({
      ...values,
      translations: values.translations.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    })
  }

  return (
    <Container>
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}
        <fieldset className="flex flex-col gap-3" disabled={!canSave}>
          <div className="flex flex-col gap-1">
            <Label htmlFor="status">Status</Label>
            <Select
              value={values.status}
              onValueChange={(status) => onChange({ ...values, status: status as PageStatus })}
            >
              <SelectTrigger id="status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="published">Published</SelectItem>
              </SelectContent>
            </Select>
            <Hint>Only published pages are served on the storefront.</Hint>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="robots">Robots</Label>
            <Input
              id="robots"
              value={values.robots}
              placeholder="noindex, nofollow"
              onChange={(event) => onChange({ ...values, robots: event.target.value })}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Translations</Label>
            <Tabs defaultValue={values.translations[0]?.lang ?? "en"}>
              <TabsList>
                {values.translations.map((item) => (
                  <TabsTrigger key={item.lang} value={item.lang}>
                    {item.lang}
                  </TabsTrigger>
                ))}
              </TabsList>
              {values.translations.map((item, index) => (
                <TabsContent key={item.lang} value={item.lang} className="flex flex-col gap-2">
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`title-${item.lang}`}>Title ({item.lang})</Label>
                    <Input
                      id={`title-${item.lang}`}
                      value={item.title}
                      aria-invalid={errors.translations ? true : undefined}
                      onChange={(event) => rename(index, { title: event.target.value })}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`slug-${item.lang}`}>Slug ({item.lang})</Label>
                    <Input
                      id={`slug-${item.lang}`}
                      value={item.slug}
                      onChange={(event) => rename(index, { slug: event.target.value })}
                    />
                    <Hint>
                      Leave empty to generate from the title; an unchanged stored slug is kept.
                    </Hint>
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <Label htmlFor={`body-${item.lang}`}>Body ({item.lang})</Label>
                      <Button
                        type="button"
                        size="small"
                        variant="secondary"
                        onClick={() => setPreview((current) => !current)}
                      >
                        {preview ? "Edit" : "Preview"}
                      </Button>
                    </div>
                    {preview ? (
                      <div
                        className="min-h-64 space-y-3 rounded-lg border border-border bg-card p-4 text-sm"
                        // biome-ignore lint/security/noDangerouslySetInnerHtml: markdown-it runs with html disabled, so raw HTML never reaches the preview
                        dangerouslySetInnerHTML={{ __html: renderMarkdown(item.bodyMd) }}
                      />
                    ) : (
                      <Textarea
                        id={`body-${item.lang}`}
                        className="min-h-64 font-mono text-sm"
                        value={item.bodyMd}
                        onChange={(event) => rename(index, { bodyMd: event.target.value })}
                      />
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`seoTitle-${item.lang}`}>SEO title ({item.lang})</Label>
                    <Input
                      id={`seoTitle-${item.lang}`}
                      value={item.seoTitle}
                      onChange={(event) => rename(index, { seoTitle: event.target.value })}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`seoDescription-${item.lang}`}>
                      SEO description ({item.lang})
                    </Label>
                    <Input
                      id={`seoDescription-${item.lang}`}
                      value={item.seoDescription}
                      onChange={(event) => rename(index, { seoDescription: event.target.value })}
                    />
                  </div>
                </TabsContent>
              ))}
            </Tabs>
            {errors.translations ? <Hint variant="error">{errors.translations}</Hint> : null}
          </div>
        </fieldset>

        {channels ? (
          <ChannelsField
            channels={channels}
            value={channelIds}
            noun="page"
            disabled={!canSave}
            onChange={onChannelChange}
          />
        ) : null}

        <div className="flex items-center justify-end gap-2">
          {children}
          {canSave ? (
            <Button type="submit" isLoading={pending}>
              {mode === "create" ? "Create" : "Save"}
            </Button>
          ) : null}
        </div>
      </form>
    </Container>
  )
}
