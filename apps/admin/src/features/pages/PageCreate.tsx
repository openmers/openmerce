import { Container, Heading, toast } from "@openmers/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { PageForm } from "./PageForm"
import {
  buildPageCreate,
  channelLanguages,
  emptyPage,
  type PageErrors,
  type PageFormValues,
} from "./pagesForm"

export function PageCreate() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [values, setValues] = useState<PageFormValues>(() => emptyPage(["en"]))
  const [channelIds, setChannelIds] = useState<string[]>([])
  const [errors, setErrors] = useState<PageErrors>({})
  const canReadChannels = can("channels:read")
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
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
      const { input, errors: found } = buildPageCreate(values)
      if (Object.keys(found).length > 0) throw Object.assign(new Error("invalid"), { found })
      const result = await api.admin.pages.create(input)
      if (channelIds.length > 0) {
        await api.admin.pages.setChannels({ publicId: result.publicId, channelIds })
      }
      return result
    },
    onSuccess: (result) => {
      toast.success("Page created")
      void navigate({ to: "/pages/$pageId", params: { pageId: result.publicId } })
    },
    onError: (error) => {
      const found = (error as { found?: PageErrors }).found
      setErrors(found ?? { form: toApiError(error).message })
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <Container>
        <Heading level="h1">New page</Heading>
      </Container>
      <PageForm
        mode="create"
        values={values}
        errors={errors}
        canSave={can("pages:write")}
        pending={create.isPending}
        channels={canReadChannels ? channels.data : undefined}
        channelIds={channelIds}
        onChannelChange={setChannelIds}
        onChange={setValues}
        onSubmit={() => create.mutate()}
      />
    </div>
  )
}
