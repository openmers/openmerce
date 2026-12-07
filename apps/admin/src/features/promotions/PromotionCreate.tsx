import { Container, Heading, toast } from "@openmers/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useEffect, useRef, useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { $channel } from "../../lib/channel"
import { usePermissions } from "../../lib/permissions"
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
  const channelsTouched = useRef(false)
  const activeCode = $channel.get()

  // Tick the active channel once options arrive; a user toggle above wins.
  useEffect(() => {
    const options = channels.data
    if (!options || channelsTouched.current) return
    // No stored choice: the API resolves the channel from Host, shown here as the default one.
    const active = options.find((channel) =>
      activeCode ? channel.code === activeCode : channel.isDefault,
    )
    if (!active) return
    setValues((current) =>
      current.channelIds.length === 0 ? { ...current, channelIds: [active.id] } : current,
    )
  }, [channels.data, activeCode])

  const create = useMutation({
    mutationFn: async ({ input, channelIds }: Submit) => {
      const result = await api.admin.promotions.create(input)
      if (channelIds) {
        await api.admin.promotions.setChannels({ publicId: result.publicId, channelIds })
      }
      return result
    },
    onSuccess: (result) => {
      toast.success("Promotion created")
      void navigate({ to: "/promotions/$promotionId", params: { promotionId: result.publicId } })
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  const channelOptions = canReadChannels ? channels.data : undefined

  function changeValues(next: PromotionFormValues) {
    if (next.channelIds !== values.channelIds) channelsTouched.current = true
    setValues(next)
  }

  function submit() {
    const { input, errors: found } = buildCreate(values)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    // Untouched: the API already linked the request channel, so do not replace that link.
    const channelIds = channelOptions && channelsTouched.current ? values.channelIds : undefined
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
