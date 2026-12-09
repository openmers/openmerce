import { Container, Heading, toast } from "@openmers/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { orpc, rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { useDefaultChannel } from "../channels/useDefaultChannel"
import { PromotionForm } from "./PromotionForm"
import {
  buildCreate,
  type CreateInput,
  emptyPromotion,
  type FieldErrors,
  type PromotionFormValues,
} from "./promotionsForm"

type Submit = { input: CreateInput; channelIds?: string[] }

/** New promotion; the API links the caller's channel, then `setChannels` applies the selection. */
export function PromotionCreate() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [values, setValues] = useState<PromotionFormValues>(emptyPromotion)
  const [errors, setErrors] = useState<FieldErrors>({})
  const canReadChannels = can("channels:read")
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })
  const channelOptions = canReadChannels ? channels.data : undefined
  const selection = useDefaultChannel({
    channels: channelOptions,
    value: values.channelIds,
    onChange: (channelIds) => setValues((current) => ({ ...current, channelIds })),
  })

  const create = useMutation({
    mutationFn: async ({ input, channelIds }: Submit) => {
      const result = await rpc.admin.promotions.create(input)
      if (channelIds) {
        await rpc.admin.promotions.setChannels({ publicId: result.publicId, channelIds })
      }
      return result
    },
    onSuccess: (result) => {
      toast.success("Promotion created")
      void navigate({ to: "/promotions/$promotionId", params: { promotionId: result.publicId } })
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  function changeValues(next: PromotionFormValues) {
    if (next.channelIds !== values.channelIds) selection.markTouched()
    setValues(next)
  }

  function submit() {
    const { input, errors: found } = buildCreate(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    // Untouched: the API already linked the request channel, so do not replace that link.
    const channelIds = channelOptions && selection.isTouched() ? values.channelIds : undefined
    create.mutate({ input, channelIds })
  }

  return (
    <div className="flex flex-col gap-4">
      <Container>
        <Heading level="h1">New promotion</Heading>
      </Container>
      <PromotionForm
        mode="create"
        values={values}
        errors={errors}
        canSave={can("promotions:write")}
        pending={create.isPending}
        onChange={changeValues}
        onSubmit={submit}
        channels={channelOptions}
      />
    </div>
  )
}
