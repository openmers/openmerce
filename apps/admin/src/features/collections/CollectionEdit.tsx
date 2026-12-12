import { Alert, Container, Heading, Skeleton, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { sameChannels } from "../channels/channelIds"
import { CollectionDelete } from "./CollectionDelete"
import { CollectionForm, type ParentOption } from "./CollectionForm"
import { CollectionProducts } from "./CollectionProducts"
import {
  buildCollectionUpdate,
  type CollectionDetail,
  type CollectionErrors,
  toCollectionValues,
} from "./collectionsForm"
import { DuplicateCollectionButton } from "./DuplicateCollectionButton"

export function CollectionEdit({ publicId }: { publicId: string }) {
  const query = useQuery(rpc.admin.collections.get.queryOptions({ input: { publicId } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return <EditForm key={query.data.publicId} collection={query.data} />
}

/** Edits fields, translations, channels and membership; parent/position changes go through `move`. */
function EditForm({ collection }: { collection: CollectionDetail }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("products:write")
  const canReadChannels = can("channels:read")
  const channels = useQuery({
    ...rpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })
  const list = useQuery({
    ...rpc.admin.collections.list.queryOptions({ input: { limit: 100 } }),
    enabled: can("products:read"),
  })
  const parents: ParentOption[] = (list.data?.items ?? [])
    .filter((item) => item.publicId !== collection.publicId)
    .map((item) => ({ publicId: item.publicId, label: item.name || item.slug || item.publicId }))

  const [base, setBase] = useState(collection)
  const [values, setValues] = useState(() => toCollectionValues(collection, []))
  const [channelIds, setChannelIds] = useState<string[]>(() => [...collection.channelIds])
  const [errors, setErrors] = useState<CollectionErrors>({})

  const save = useMutation({
    mutationFn: async () => {
      const built = buildCollectionUpdate(base, values)
      if (Object.keys(built.errors).length > 0) throw Object.assign(new Error("invalid"), { built })
      const result = await rpc.admin.collections.update(built.input)
      const nextParentId = values.parentId === "" ? null : values.parentId
      const nextPosition = values.position.trim() === "" ? base.position : Number(values.position)
      if (nextParentId !== base.parentId || nextPosition !== base.position) {
        await rpc.admin.collections.move({
          publicId: result.publicId,
          parentId: nextParentId,
          position: nextPosition,
        })
      }
      if (canReadChannels && !sameChannels(channelIds, base.channelIds)) {
        await rpc.admin.collections.setChannels({ publicId: result.publicId, channelIds })
      }
      return result
    },
    onSuccess: (result) => {
      toast.success("Collection saved")
      setBase((current) => ({
        ...current,
        version: result.version,
        parentId: values.parentId === "" ? null : values.parentId,
        position: values.position.trim() === "" ? current.position : Number(values.position),
        channelIds,
        translations: values.translations.map((item) => ({
          lang: item.lang,
          name: item.name.trim(),
          slug: item.slug.trim(),
          description: item.description || null,
          seoTitle: item.seoTitle || null,
          seoDescription: item.seoDescription || null,
        })),
      }))
      void queryClient.invalidateQueries({
        queryKey: rpc.admin.collections.get.key({ input: { publicId: result.publicId } }),
      })
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-center justify-between gap-3">
        <Heading level="h1">{values.translations[0]?.name || base.publicId}</Heading>
        <div className="flex items-center gap-2">
          {canSave ? <DuplicateCollectionButton publicId={base.publicId} /> : null}
          {can("products:delete") ? (
            <CollectionDelete publicId={base.publicId} version={base.version} />
          ) : null}
        </div>
      </Container>
      <CollectionForm
        mode="edit"
        values={values}
        errors={errors}
        canSave={canSave}
        pending={save.isPending}
        parents={parents}
        inheritedFilters={base.inheritedFilters}
        channels={canReadChannels ? channels.data : undefined}
        channelIds={channelIds}
        onChannelChange={setChannelIds}
        onChange={setValues}
        onSubmit={() => save.mutate()}
      />
      <Container>
        <CollectionProducts
          collection={base}
          canWrite={canSave}
          onSaved={(productPublicIds) => setBase((current) => ({ ...current, productPublicIds }))}
        />
      </Container>
    </div>
  )
}
