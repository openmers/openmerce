import {
  Alert,
  Button,
  FocusModal,
  FocusModalBody,
  FocusModalClose,
  FocusModalContent,
  FocusModalFooter,
  FocusModalHeader,
  FocusModalTitle,
  Hint,
  Input,
  Label,
  toast,
} from "@openmers/ui"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { type ChannelOption, ChannelsField } from "../channels/ChannelsField"
import { sameChannels } from "../channels/channelIds"
import {
  buildFacetValueCreate,
  buildFacetValueUpdate,
  emptyFacetValue,
  type FacetErrors,
  type FacetValueDetail,
  type FacetValueFormValues,
  toFacetValueValues,
} from "./facetsForm"

/** Add or edit one facet value and, on edit, replace its channel set only when it changed. */
export function FacetValueDialog({
  open,
  onOpenChange,
  facetCode,
  value,
  languages,
  channels,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  facetCode: string
  /** `undefined` adds a new value. */
  value?: FacetValueDetail
  languages: string[]
  /** `undefined` when the admin cannot list channels; the assignment section is then hidden. */
  channels?: ChannelOption[]
  onSaved: () => void
}) {
  const queryClient = useQueryClient()
  const [values, setValues] = useState<FacetValueFormValues>(() =>
    value ? toFacetValueValues(value, languages) : emptyFacetValue(languages),
  )
  const [channelIds, setChannelIds] = useState<string[]>(() => [...(value?.channelIds ?? [])])
  const [errors, setErrors] = useState<FacetErrors>({})

  const save = useMutation({
    mutationFn: async () => {
      if (!value) {
        const built = buildFacetValueCreate(facetCode, values)
        setErrors(built.errors)
        if (Object.keys(built.errors).length > 0) return null
        return api.admin.facets.values.create(built.input)
      }
      const built = buildFacetValueUpdate(facetCode, value, values)
      setErrors(built.errors)
      if (Object.keys(built.errors).length > 0) return null
      const result = await api.admin.facets.values.update(built.input)
      if (channels && !sameChannels(channelIds, value.channelIds)) {
        await api.admin.facets.values.setChannels({
          facetCode,
          code: result.code,
          channelIds,
        })
      }
      return result
    },
    onSuccess: (result) => {
      if (!result) return
      toast.success(value ? "Facet value saved" : "Facet value created")
      void queryClient.invalidateQueries({
        queryKey: orpc.admin.facets.get.key({ input: { code: facetCode } }),
      })
      onSaved()
      onOpenChange(false)
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  function rename(lang: string, name: string) {
    setValues((current) => ({
      ...current,
      translations: current.translations.map((item) =>
        item.lang === lang ? { ...item, name } : item,
      ),
    }))
  }

  return (
    <FocusModal open={open} onOpenChange={onOpenChange}>
      <FocusModalContent>
        <FocusModalHeader>
          <FocusModalTitle>{value ? "Edit facet value" : "New facet value"}</FocusModalTitle>
        </FocusModalHeader>
        <FocusModalBody>
          <div className="flex flex-col gap-3">
            {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}
            <div className="flex flex-col gap-1">
              <Label htmlFor="value-code">Code</Label>
              <Input
                id="value-code"
                value={values.code}
                aria-invalid={errors.code ? true : undefined}
                onChange={(event) => setValues({ ...values, code: event.target.value })}
              />
              {errors.code ? <Hint variant="error">{errors.code}</Hint> : null}
            </div>
            {values.translations.map((item) => (
              <div key={item.lang} className="flex flex-col gap-1">
                <Label htmlFor={`value-name-${item.lang}`}>Name ({item.lang})</Label>
                <Input
                  id={`value-name-${item.lang}`}
                  value={item.name}
                  aria-invalid={errors.translations ? true : undefined}
                  onChange={(event) => rename(item.lang, event.target.value)}
                />
              </div>
            ))}
            {errors.translations ? <Hint variant="error">{errors.translations}</Hint> : null}
            {value && channels ? (
              <ChannelsField
                channels={channels}
                value={channelIds}
                noun="facet value"
                disabled={false}
                onChange={setChannelIds}
              />
            ) : null}
          </div>
        </FocusModalBody>
        <FocusModalFooter>
          <FocusModalClose asChild>
            <Button type="button" variant="secondary" disabled={save.isPending}>
              Cancel
            </Button>
          </FocusModalClose>
          <Button type="button" isLoading={save.isPending} onClick={() => save.mutate()}>
            {value ? "Save" : "Create"}
          </Button>
        </FocusModalFooter>
      </FocusModalContent>
    </FocusModal>
  )
}
