import { Alert, Container, Heading, Skeleton, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { sameChannels } from "../channels/channelIds"
import { FacetDelete } from "./FacetDelete"
import { FacetForm } from "./FacetForm"
import { FacetValuesTable } from "./FacetValuesTable"
import {
  buildFacetUpdate,
  type FacetDetail,
  type FacetErrors,
  type FacetUpdateInput,
  toFacetValues,
} from "./facetsForm"

type Save = { input: FacetUpdateInput; channelIds?: string[] }

export function FacetEdit({ code }: { code: string }) {
  const query = useQuery(orpc.admin.facets.get.queryOptions({ input: { code } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return <EditForm key={query.data.code} facet={query.data} />
}

/** Edits the facet and its channels; `setChannels` runs only when the channel set changed. */
function EditForm({ facet }: { facet: FacetDetail }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("products:write")
  const canReadChannels = can("channels:read")
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })
  const channelOptions = canReadChannels ? channels.data : undefined
  const [base, setBase] = useState(facet)
  const [values, setValues] = useState(() => toFacetValues(facet, []))
  const [channelIds, setChannelIds] = useState<string[]>(() => [...facet.channelIds])
  const [errors, setErrors] = useState<FacetErrors>({})

  const save = useMutation({
    mutationFn: async ({ input, channelIds }: Save) => {
      const result = await api.admin.facets.update(input)
      if (channelIds) {
        await api.admin.facets.setChannels({ code: result.code, channelIds })
      }
      return result
    },
    onSuccess: (result) => {
      toast.success("Facet saved")
      if (result.code !== base.code) {
        void navigate({
          to: "/settings/facets/$facetCode",
          params: { facetCode: result.code },
        })
        return
      }
      setBase((current) => ({
        ...current,
        code: result.code,
        private: values.private,
        translations: values.translations.map((item) => ({
          lang: item.lang,
          name: item.name.trim(),
        })),
        channelIds,
      }))
      void queryClient.invalidateQueries({
        queryKey: orpc.admin.facets.get.key({ input: { code: result.code } }),
      })
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  function submit() {
    const built = buildFacetUpdate(base, values)
    setErrors(built.errors)
    if (Object.keys(built.errors).length > 0) return
    const changed = channelOptions ? !sameChannels(channelIds, base.channelIds) : false
    save.mutate({ input: built.input, channelIds: changed ? channelIds : undefined })
  }

  const languages = values.translations.map((item) => item.lang)

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-center justify-between gap-3">
        <Heading level="h1">{base.code}</Heading>
        {canSave ? <FacetDelete code={base.code} /> : null}
      </Container>
      <FacetForm
        mode="edit"
        values={values}
        errors={errors}
        canSave={canSave}
        pending={save.isPending}
        channels={channelOptions}
        channelIds={channelIds}
        onChannelChange={setChannelIds}
        onChange={setValues}
        onSubmit={submit}
      />
      <Container>
        <FacetValuesTable
          facet={base}
          languages={languages}
          channels={channelOptions}
          canWrite={canSave}
        />
      </Container>
    </div>
  )
}
