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
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Text,
  Textarea,
} from "@openmers/ui"
import type { FormEvent, ReactNode } from "react"
import { type ChannelOption, ChannelsField } from "../channels/ChannelsField"
import type {
  CollectionErrors,
  CollectionFormValues,
  CollectionTranslationValues,
  InheritedFilterGroup,
} from "./collectionsForm"
import { inheritedFilterGroups } from "./collectionsForm"

export type ParentOption = { publicId: string; label: string }

/** Controlled collection fields; the caller validates against the mirrored contract rules. */
export function CollectionForm({
  mode,
  values,
  errors,
  canSave,
  pending,
  parents,
  inheritedFilters = [],
  channels,
  channelIds,
  onChange,
  onChannelChange,
  onSubmit,
  children,
}: {
  mode: "create" | "edit"
  values: CollectionFormValues
  errors: CollectionErrors
  canSave: boolean
  pending: boolean
  parents: ParentOption[]
  /** Ancestors whose filters this collection inherits; empty when there is none. */
  inheritedFilters?: InheritedFilterGroup[]
  /** `undefined` when the admin cannot list channels; the section is then hidden. */
  channels?: ChannelOption[]
  channelIds: string[]
  onChange: (values: CollectionFormValues) => void
  onChannelChange: (channelIds: string[]) => void
  onSubmit: () => void
  children?: ReactNode
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  const inherited = inheritedFilterGroups(inheritedFilters)

  function rename(index: number, patch: Partial<CollectionTranslationValues>) {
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
            <Label htmlFor="parentId">Parent collection</Label>
            <Select
              value={values.parentId === "" ? "__root__" : values.parentId}
              onValueChange={(parentId) =>
                onChange({ ...values, parentId: parentId === "__root__" ? "" : parentId })
              }
            >
              <SelectTrigger id="parentId">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__root__">No parent (root)</SelectItem>
                {parents.map((parent) => (
                  <SelectItem key={parent.publicId} value={parent.publicId}>
                    {parent.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {mode === "edit" ? (
              <Hint>
                Moving a collection under summarises it under the new parent and reorders it.
              </Hint>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Switch
                id="inheritFilters"
                checked={values.inheritFilters}
                onCheckedChange={(checked) => onChange({ ...values, inheritFilters: checked })}
              />
              <Label htmlFor="inheritFilters">Inherit filters from parent</Label>
            </div>
            {values.parentId !== "" && values.inheritFilters ? (
              <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
                {inherited.length === 0 ? (
                  <Text size="small">No filters to inherit from this parent chain.</Text>
                ) : (
                  inherited.map((group) => (
                    <div key={group.parentId} className="flex flex-col gap-1">
                      <Text size="small" weight="plus">
                        Inherited from {group.parentName}
                      </Text>
                      <ul className="list-disc pl-5 text-sm">
                        {group.labels.map((label) => (
                          <li key={`${group.parentId}-${label}`}>{label}</li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
                <Hint>
                  Products must match this collection's own filters and every inherited filter.
                </Hint>
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="position">Position</Label>
            <Input
              id="position"
              inputMode="numeric"
              value={values.position}
              aria-invalid={errors.position ? true : undefined}
              onChange={(event) => onChange({ ...values, position: event.target.value })}
            />
            {errors.position ? <Hint variant="error">{errors.position}</Hint> : null}
          </div>

          <div className="flex flex-col gap-2">
            <Label>Names and slugs</Label>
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
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`seoTitle-${item.lang}`}>SEO title ({item.lang})</Label>
                    <Input
                      id={`seoTitle-${item.lang}`}
                      value={item.seoTitle}
                      onChange={(event) => rename(index, { seoTitle: event.target.value })}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={`description-${item.lang}`}>Description ({item.lang})</Label>
                    <Textarea
                      id={`description-${item.lang}`}
                      value={item.description}
                      onChange={(event) => rename(index, { description: event.target.value })}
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
            noun="collection"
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
