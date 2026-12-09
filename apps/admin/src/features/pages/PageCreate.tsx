import {
  Container,
  Heading,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toast,
} from "@openmers/ui"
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

  const templates = useQuery(orpc.admin.pages.legalTemplates.queryOptions())

  function applyTemplate(key: string) {
    const template = templates.data?.find((item) => item.key === key)
    if (!template) return
    setValues((current) => ({
      ...current,
      translations: current.translations.map((item, index) =>
        index === 0
          ? { ...item, title: template.title, slug: template.slug, bodyMd: template.bodyMd }
          : item,
      ),
    }))
  }

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-col gap-3">
        <Heading level="h1">New page</Heading>
        {templates.data ? (
          <div className="flex max-w-sm flex-col gap-1">
            <Label>Start from a legal draft (not legal text, needs review)</Label>
            <Select onValueChange={applyTemplate}>
              <SelectTrigger aria-label="Legal draft">
                <SelectValue placeholder="No template" />
              </SelectTrigger>
              <SelectContent>
                {templates.data.map((item) => (
                  <SelectItem key={item.key} value={item.key}>
                    {item.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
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
