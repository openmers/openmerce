import {
  Button,
  Hint,
  Input,
  Label,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@openmers/ui"
import { useState } from "react"
import { renderMarkdown } from "./markdown"
import type { PostErrors, PostFormValues, PostTranslationValues } from "./postsForm"

/** Per-language title, slug, excerpt, Markdown body and SEO fields. */
export function PostTranslationFields({
  values,
  errors,
  onChange,
}: {
  values: PostFormValues
  errors: PostErrors
  onChange: (values: PostFormValues) => void
}) {
  const [preview, setPreview] = useState(false)

  function rename(index: number, patch: Partial<PostTranslationValues>) {
    onChange({
      ...values,
      translations: values.translations.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    })
  }

  return (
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
              <Hint>Leave empty to generate from the title; an unchanged stored slug is kept.</Hint>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`excerpt-${item.lang}`}>Excerpt ({item.lang})</Label>
              <Textarea
                id={`excerpt-${item.lang}`}
                value={item.excerpt}
                onChange={(event) => rename(index, { excerpt: event.target.value })}
              />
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
                  // biome-ignore lint/security/noDangerouslySetInnerHtml: markdown-it runs with html disabled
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
              <Label htmlFor={`seoDescription-${item.lang}`}>SEO description ({item.lang})</Label>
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
  )
}
