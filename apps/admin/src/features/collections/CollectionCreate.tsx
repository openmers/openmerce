import { Container, Heading, toast } from "@openmers/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { CollectionForm, type ParentOption } from "./CollectionForm"
import {
  buildCollectionCreate,
  type CollectionErrors,
  type CollectionFormValues,
  channelLanguages,
  emptyCollection,
} from "./collectionsForm"

export function CollectionCreate() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [values, setValues] = useState<CollectionFormValues>(() => emptyCollection(["en"]))
  const [errors, setErrors] = useState<CollectionErrors>({})
  const canReadChannels = can("channels:read")
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })
  const list = useQuery({
    ...orpc.admin.collections.list.queryOptions({ input: { limit: 100 } }),
    enabled: can("products:read"),
  })
  const parents: ParentOption[] = (list.data?.items ?? []).map((item) => ({
    publicId: item.publicId,
    label: item.name || item.slug || item.publicId,
  }))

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
        translations: [
          ...current.translations,
          ...missing.map((lang) => ({
            lang,
            name: "",
            slug: "",
            description: "",
            seoTitle: "",
            seoDescription: "",
          })),
        ],
      }
    })
  }, [channels.data])

  const create = useMutation({
    mutationFn: (input: Parameters<typeof api.admin.collections.create>[0]) =>
      api.admin.collections.create(input),
    onSuccess: (result) => {
      toast.success("Collection created")
      void navigate({ to: "/collections/$collectionId", params: { collectionId: result.publicId } })
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  function submit() {
    const { input, errors: found } = buildCollectionCreate(values)
    setErrors(found)
    if (Object.keys(found).length === 0) create.mutate(input)
  }

  return (
    <div className="flex flex-col gap-4">
      <Container>
        <Heading level="h1">New collection</Heading>
      </Container>
      <CollectionForm
        mode="create"
        values={values}
        errors={errors}
        canSave={can("products:write")}
        pending={create.isPending}
        parents={parents}
        channels={canReadChannels ? channels.data : undefined}
        channelIds={[]}
        onChannelChange={() => undefined}
        onChange={setValues}
        onSubmit={submit}
      />
    </div>
  )
}
