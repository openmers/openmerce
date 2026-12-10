import { Container, Heading, toast } from "@openmers/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { PostForm } from "./PostForm"
import {
  buildPostCreate,
  channelLanguages,
  coverMediaOptions,
  emptyPost,
  type PostErrors,
  type PostFormValues,
} from "./postsForm"

export function PostCreate() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [values, setValues] = useState<PostFormValues>(() => emptyPost(["en"]))
  const [channelIds, setChannelIds] = useState<string[]>([])
  const [tagIds, setTagIds] = useState<string[]>([])
  const [errors, setErrors] = useState<PostErrors>({})
  const canReadChannels = can("channels:read")
  const canReadTags = can("pages:read")
  const canReadMedia = can("media:read")
  const media = useQuery({
    ...rpc.admin.media.list.queryOptions({ input: { limit: 50 } }),
    enabled: canReadMedia,
  })
  const channels = useQuery({
    ...rpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })
  const tags = useQuery({
    ...rpc.admin.postTags.list.queryOptions({ input: { limit: 100 } }),
    enabled: canReadTags,
  })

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
            title: "",
            slug: "",
            excerpt: "",
            bodyMd: "",
            seoTitle: "",
            seoDescription: "",
          })),
        ],
      }
    })
  }, [channels.data])

  const create = useMutation({
    mutationFn: async () => {
      const { input, errors: found } = buildPostCreate(values)
      if (Object.keys(found).length > 0) throw Object.assign(new Error("invalid"), { found })
      const result = await rpc.admin.posts.create(input)
      if (channelIds.length > 0) {
        await rpc.admin.posts.setChannels({ publicId: result.publicId, channelIds })
      }
      if (tagIds.length > 0) {
        await rpc.admin.posts.setTags({ publicId: result.publicId, tagIds })
      }
      return result
    },
    onSuccess: (result) => {
      toast.success("Post created")
      void navigate({ to: "/blog/$postId", params: { postId: result.publicId } })
    },
    onError: (error) => {
      const found = (error as { found?: PostErrors }).found
      setErrors(found ?? { form: toApiError(error).message })
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <Container>
        <Heading level="h1">New post</Heading>
      </Container>
      <PostForm
        mode="create"
        values={values}
        errors={errors}
        canSave={can("pages:write")}
        pending={create.isPending}
        channels={canReadChannels ? channels.data : undefined}
        channelIds={channelIds}
        tags={canReadTags ? tags.data?.items : undefined}
        tagIds={tagIds}
        media={canReadMedia ? coverMediaOptions(media.data?.items ?? []) : undefined}
        onChannelChange={setChannelIds}
        onTagChange={setTagIds}
        onChange={setValues}
        onSubmit={() => create.mutate()}
      />
    </div>
  )
}
