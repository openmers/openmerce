import { Alert, Button, Container, Heading, Skeleton, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { apiErrorCode, toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { DuplicatePromotionButton } from "./DuplicatePromotionButton"
import { PromotionDelete } from "./PromotionDelete"
import { PromotionForm } from "./PromotionForm"
import {
  buildUpdate,
  type FieldErrors,
  type PromotionDetail,
  type PromotionFormValues,
  sameChannels,
  toValues,
  type UpdateInput,
} from "./promotionsForm"

type Submit = { input: UpdateInput; channelIds?: string[] }

export function PromotionEdit({ id }: { id: string }) {
  const query = useQuery(rpc.admin.promotions.get.queryOptions({ input: { publicId: id } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return <EditForm key={query.data.publicId} promotion={query.data} />
}

/** Edits against `base`; `setChannels` runs only when the channel set changed. */
function EditForm({ promotion }: { promotion: PromotionDetail }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("promotions:write")
  const [base, setBase] = useState(promotion)
  const [values, setValues] = useState<PromotionFormValues>(() => toValues(promotion))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [conflict, setConflict] = useState(false)
  const canReadChannels = can("channels:read")
  const channels = useQuery({
    ...rpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })

  const save = useMutation({
    mutationFn: async ({ input, channelIds }: Submit) => {
      const result = await rpc.admin.promotions.update(input)
      if (channelIds) {
        await rpc.admin.promotions.setChannels({ publicId: input.publicId, channelIds })
      }
      return result
    },
    onSuccess: (result) => {
      setBase((current) => ({
        ...current,
        version: result.version,
        channelIds: values.channelIds,
      }))
      setConflict(false)
      toast.success("Promotion saved")
      void queryClient.invalidateQueries({
        queryKey: rpc.admin.promotions.get.key({ input: { publicId: promotion.publicId } }),
      })
    },
    onError: (error) => {
      if (apiErrorCode(error) === "CONFLICT") {
        setConflict(true)
        return
      }
      setErrors({ form: toApiError(error).message })
    },
  })

  async function reload() {
    const fresh = await rpc.admin.promotions.get({ publicId: promotion.publicId })
    setBase(fresh)
    setValues(toValues(fresh))
    setErrors({})
    setConflict(false)
  }

  function submit() {
    const { input, errors: found } = buildUpdate(base, values)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    const channelOptions = canReadChannels ? channels.data : undefined
    const changed = channelOptions ? !sameChannels(values.channelIds, base.channelIds) : false
    save.mutate({ input, channelIds: changed ? values.channelIds : undefined })
  }

  const channelOptions = canReadChannels ? channels.data : undefined

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-center justify-between gap-3">
        <Heading level="h1">{promotion.name}</Heading>
        {canSave ? (
          <div className="flex items-center gap-2">
            <DuplicatePromotionButton publicId={promotion.publicId} />
            <PromotionDelete publicId={promotion.publicId} />
          </div>
        ) : null}
      </Container>
      {conflict ? (
        <Container className="flex flex-wrap items-center gap-3">
          <Alert variant="warning">
            Someone else saved this promotion while you were editing. Reload to see the current
            values.
          </Alert>
          <Button type="button" variant="secondary" onClick={() => void reload()}>
            Reload
          </Button>
        </Container>
      ) : null}
      <PromotionForm
        mode="edit"
        values={values}
        errors={errors}
        canSave={canSave}
        pending={save.isPending}
        onChange={setValues}
        onSubmit={submit}
        channels={channelOptions}
      />
    </div>
  )
}
