import { Container, Heading, toast } from "@openmers/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { FacetForm } from "./FacetForm"
import {
  buildFacetCreate,
  channelLanguages,
  emptyFacet,
  type FacetErrors,
  type FacetFormValues,
} from "./facetsForm"

/** New facet; names are collected for every language the channels use. */
export function FacetCreate() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [values, setValues] = useState<FacetFormValues>(() => emptyFacet(["en"]))
  const [errors, setErrors] = useState<FacetErrors>({})
  const canReadChannels = can("channels:read")
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })

  // Add a name field for each channel language as soon as the list resolves; never remove one.
  useEffect(() => {
    if (!channels.data) return
    const languages = channelLanguages(channels.data)
    setValues((current) => {
      const missing = languages.filter(
        (lang) => !current.translations.some((item) => item.lang === lang),
      )
      if (missing.length === 0) return current
      return {
        ...current,
        translations: [...current.translations, ...missing.map((lang) => ({ lang, name: "" }))],
      }
    })
  }, [channels.data])

  const create = useMutation({
    mutationFn: (input: Parameters<typeof api.admin.facets.create>[0]) =>
      api.admin.facets.create(input),
    onSuccess: (result) => {
      toast.success("Facet created")
      void navigate({
        to: "/settings/facets/$facetCode",
        params: { facetCode: result.code },
      })
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  function submit() {
    const { input, errors: found } = buildFacetCreate(values)
    setErrors(found)
    if (Object.keys(found).length === 0) create.mutate(input)
  }

  return (
    <div className="flex flex-col gap-4">
      <Container>
        <Heading level="h1">New facet</Heading>
      </Container>
      <FacetForm
        mode="create"
        values={values}
        errors={errors}
        canSave={can("products:write")}
        pending={create.isPending}
        channelIds={[]}
        onChannelChange={() => undefined}
        onChange={setValues}
        onSubmit={submit}
      />
    </div>
  )
}
