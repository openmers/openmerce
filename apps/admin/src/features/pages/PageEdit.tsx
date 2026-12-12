import { Alert, Container, Heading, Skeleton, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { sameChannels } from "../channels/channelIds"
import { DuplicatePageButton } from "./DuplicatePageButton"
import { PageDelete } from "./PageDelete"
import { PageForm } from "./PageForm"
import {
  buildPageUpdate,
  type PageDetail,
  type PageErrors,
  type PageFormValues,
  toPageValues,
} from "./pagesForm"

export function PageEdit({ publicId }: { publicId: string }) {
  const query = useQuery(rpc.admin.pages.get.queryOptions({ input: { publicId } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return <EditForm key={query.data.publicId} page={query.data} />
}

/** Edits fields, translations and channels of one page. */
function EditForm({ page }: { page: PageDetail }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("pages:write")
  const canReadChannels = can("channels:read")
  const channels = useQuery({
    ...rpc.admin.channels.list.queryOptions(),
    enabled: canReadChannels,
  })

  const [base, setBase] = useState(page)
  const [values, setValues] = useState<PageFormValues>(() => toPageValues(page, []))
  const [channelIds, setChannelIds] = useState<string[]>(() => [...page.channelIds])
  const [errors, setErrors] = useState<PageErrors>({})

  const save = useMutation({
    mutationFn: async () => {
      const { input, errors: found } = buildPageUpdate(base, values)
      if (Object.keys(found).length > 0) throw Object.assign(new Error("invalid"), { found })
      const result = await rpc.admin.pages.update(input)
      if (canReadChannels && !sameChannels(channelIds, base.channelIds)) {
        await rpc.admin.pages.setChannels({ publicId: result.publicId, channelIds })
      }
      return result
    },
    onSuccess: (result) => {
      toast.success("Page saved")
      setBase((current) => ({
        ...current,
        version: result.version,
        status: values.status,
        robots: values.robots || null,
        channelIds,
        translations: values.translations.map((item) => ({
          lang: item.lang,
          title: item.title.trim(),
          slug: item.slug.trim(),
          bodyMd: item.bodyMd,
          seoTitle: item.seoTitle || null,
          seoDescription: item.seoDescription || null,
        })),
      }))
      void queryClient.invalidateQueries({
        queryKey: rpc.admin.pages.get.key({ input: { publicId: result.publicId } }),
      })
    },
    onError: (error) => {
      const found = (error as { found?: PageErrors }).found
      setErrors(found ?? { form: toApiError(error).message })
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-center justify-between gap-3">
        <Heading level="h1">{values.translations[0]?.title || base.publicId}</Heading>
        {canSave ? (
          <div className="flex items-center gap-2">
            <DuplicatePageButton publicId={base.publicId} />
            <PageDelete publicId={base.publicId} version={base.version} />
          </div>
        ) : null}
      </Container>
      <PageForm
        mode="edit"
        values={values}
        errors={errors}
        canSave={canSave}
        pending={save.isPending}
        channels={canReadChannels ? channels.data : undefined}
        channelIds={channelIds}
        onChannelChange={setChannelIds}
        onChange={setValues}
        onSubmit={() => save.mutate()}
      />
    </div>
  )
}
