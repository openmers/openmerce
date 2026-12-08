import { Alert, Container, Heading, Skeleton, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { TagDelete } from "./TagDelete"
import { TagForm } from "./TagForm"
import {
  buildTagUpdate,
  type PostTagDetail,
  type TagErrors,
  type TagFormValues,
  toTagValues,
} from "./tagsForm"

export function TagEdit({ publicId }: { publicId: string }) {
  const query = useQuery(orpc.admin.postTags.get.queryOptions({ input: { publicId } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return <EditForm key={query.data.publicId} tag={query.data} />
}

/** Edits the translated names/slugs of one tag. */
function EditForm({ tag }: { tag: PostTagDetail }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("pages:write")
  const [base, setBase] = useState(tag)
  const [values, setValues] = useState<TagFormValues>(() => toTagValues(tag, []))
  const [errors, setErrors] = useState<TagErrors>({})

  const save = useMutation({
    mutationFn: async () => {
      const { input, errors: found } = buildTagUpdate(base, values)
      if (Object.keys(found).length > 0) throw Object.assign(new Error("invalid"), { found })
      return api.admin.postTags.update(input)
    },
    onSuccess: (result) => {
      toast.success("Tag saved")
      setBase((current) => ({ ...current, version: result.version }))
      void queryClient.invalidateQueries({
        queryKey: orpc.admin.postTags.get.key({ input: { publicId: result.publicId } }),
      })
    },
    onError: (error) => {
      const found = (error as { found?: TagErrors }).found
      setErrors(found ?? { form: toApiError(error).message })
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-center justify-between gap-3">
        <Heading level="h1">{values.translations[0]?.name || base.publicId}</Heading>
        {canSave ? <TagDelete publicId={base.publicId} version={base.version} /> : null}
      </Container>
      <TagForm
        mode="edit"
        values={values}
        errors={errors}
        canSave={canSave}
        pending={save.isPending}
        onChange={setValues}
        onSubmit={() => save.mutate()}
      />
    </div>
  )
}
