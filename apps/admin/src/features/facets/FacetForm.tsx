import { Alert, Button, Container, Hint, Input, Label, Switch } from "@openmers/ui"
import type { FormEvent, ReactNode } from "react"
import { type ChannelOption, ChannelsField } from "../channels/ChannelsField"
import type { FacetErrors, FacetFormValues } from "./facetsForm"

/** Controlled facet fields; the caller validates against the mirrored contract rules. */
export function FacetForm({
  mode,
  values,
  errors,
  canSave,
  pending,
  onChange,
  onSubmit,
  channels,
  channelIds,
  onChannelChange,
  children,
}: {
  mode: "create" | "edit"
  values: FacetFormValues
  errors: FacetErrors
  canSave: boolean
  pending: boolean
  onChange: (values: FacetFormValues) => void
  onSubmit: () => void
  /** `undefined` when the admin cannot list channels; the section is then hidden. */
  channels?: ChannelOption[]
  channelIds: string[]
  onChannelChange: (channelIds: string[]) => void
  children?: ReactNode
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  function rename(lang: string, name: string) {
    onChange({
      ...values,
      translations: values.translations.map((item) =>
        item.lang === lang ? { ...item, name } : item,
      ),
    })
  }

  return (
    <Container>
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}
        <fieldset className="flex flex-col gap-3" disabled={!canSave}>
          <div className="flex flex-col gap-1">
            <Label htmlFor="code">Code</Label>
            <Input
              id="code"
              value={values.code}
              aria-invalid={errors.code ? true : undefined}
              aria-describedby={errors.code ? "code-error" : undefined}
              onChange={(event) => onChange({ ...values, code: event.target.value })}
            />
            {mode === "edit" ? (
              <Hint>
                Changing the code updates this facet&apos;s identity everywhere it is used.
              </Hint>
            ) : null}
            {errors.code ? (
              <Hint id="code-error" variant="error">
                {errors.code}
              </Hint>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <Switch
              id="private"
              checked={values.private}
              aria-label="Private"
              onCheckedChange={(checked) => onChange({ ...values, private: checked })}
            />
            <div className="flex flex-col">
              <Label htmlFor="private">Private</Label>
              <Hint>Private facets are hidden from storefront filter menus.</Hint>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Names</Label>
            {values.translations.map((item) => (
              <div key={item.lang} className="flex flex-col gap-1">
                <Label htmlFor={`name-${item.lang}`}>Name ({item.lang})</Label>
                <Input
                  id={`name-${item.lang}`}
                  value={item.name}
                  aria-invalid={errors.translations ? true : undefined}
                  onChange={(event) => rename(item.lang, event.target.value)}
                />
              </div>
            ))}
            {errors.translations ? <Hint variant="error">{errors.translations}</Hint> : null}
          </div>
        </fieldset>

        {channels ? (
          <ChannelsField
            channels={channels}
            value={channelIds}
            noun="facet"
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
