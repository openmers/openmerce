import { Alert, Container, Heading, Skeleton, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc, rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { sameChannels } from "../channels/channelIds"
import { PostDelete } from "./PostDelete"
import { PostForm } from "./PostForm"
import {
  buildPostUpdate,
  type PostDetail,
  type PostErrors,
  type PostFormValues,
  toPostValues,
} from "./postsForm"

export function PostEdit({ publicId }: { publicId: string }) {
  const query = useQuery(orpc.admin.posts.get.queryOptions({ input: { publicId } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return <EditForm key={query.data.publicId} post={query.data} />
}

/** Edits fields, translations, tags and channels of one post. */
function EditForm({ post }: { post: PostDetail }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("pages:write")
  const canReadChannels = can("channels:read")
  const canReadTags = can("pages:read")
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })
  const tags = useQuery({
    ...rpc.admin.postTags.list.queryOptions({ input: { limit: 100 } }),
    enabled: canReadTags,
  })

  const [base, setBase] = useState(post)
  const [values, setValues] = useState<PostFormValues>(() => toPostValues(post, []))
  const [channelIds, setChannelIds] = useState<string[]>(() => [...post.channelIds])
  const [tagIds, setTagIds] = useState<string[]>(() => [...post.tagIds])
  const [errors, setErrors] = useState<PostErrors>({})

  const save = useMutation({
    mutationFn: async () => {
      const { input, errors: found } = buildPostUpdate(base, values)
      if (Object.keys(found).length > 0) throw Object.assign(new Error("invalid"), { found })
      const result = await api.admin.posts.update(input)
      if (canReadChannels && !sameChannels(channelIds, base.channelIds)) {
        await api.admin.posts.setChannels({ publicId: result.publicId, channelIds })
      }
      if (canReadTags) {
        await api.admin.posts.setTags({ publicId: result.publicId, tagIds })
      }
      return result
    },
    onSuccess: (result) => {
      toast.success("Post saved")
      setBase((current) => ({ ...current, version: result.version }))
      void queryClient.invalidateQueries({
        queryKey: orpc.admin.posts.get.key({ input: { publicId: result.publicId } }),
      })
    },
    onError: (error) => {
      const found = (error as { found?: PostErrors }).found
      setErrors(found ?? { form: toApiError(error).message })
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-center justify-between gap-3">
        <Heading level="h1">{values.translations[0]?.title || base.publicId}</Heading>
        {canSave ? <PostDelete publicId={base.publicId} version={base.version} /> : null}
      </Container>
      <PostForm
        mode="edit"
        values={values}
        errors={errors}
        canSave={canSave}
        pending={save.isPending}
        channels={canReadChannels ? channels.data : undefined}
        channelIds={channelIds}
        tags={canReadTags ? tags.data?.items : undefined}
        tagIds={tagIds}
        onChannelChange={setChannelIds}
        onTagChange={setTagIds}
        onChange={setValues}
        onSubmit={() => save.mutate()}
      />
    </div>
  )
}
