import {
  Alert,
  Button,
  Container,
  Hint,
  Input,
  Label,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@openmers/ui"
import type { FormEvent, ReactNode } from "react"
import type { TagErrors, TagFormValues, TagTranslationValues } from "./tagsForm"

/** Controlled tag fields; the caller validates against the mirrored contract rules. */
export function TagForm({
  mode,
  values,
  errors,
  canSave,
  pending,
  onChange,
  onSubmit,
  children,
}: {
  mode: "create" | "edit"
  values: TagFormValues
  errors: TagErrors
  canSave: boolean
  pending: boolean
  onChange: (values: TagFormValues) => void
  onSubmit: () => void
  children?: ReactNode
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  function rename(index: number, patch: Partial<TagTranslationValues>) {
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
                  <Label htmlFor={`name-${item.lang}`}>Name ({item.lang})</Label>
                  <Input
                    id={`name-${item.lang}`}
                    value={item.name}
                    aria-invalid={errors.translations ? true : undefined}
                    onChange={(event) => rename(index, { name: event.target.value })}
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
                    Leave empty to generate from the name; an unchanged stored slug is kept.
                  </Hint>
                </div>
              </TabsContent>
            ))}
          </Tabs>
          {errors.translations ? <Hint variant="error">{errors.translations}</Hint> : null}
        </fieldset>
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
