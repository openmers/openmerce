import { Container, Heading, toast } from "@openmers/ui"
import { useMutation } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { api } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { TagForm } from "./TagForm"
import { buildTagCreate, emptyTag, type TagErrors, type TagFormValues } from "./tagsForm"

export function TagCreate() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [values, setValues] = useState<TagFormValues>(() => emptyTag(["en"]))
  const [errors, setErrors] = useState<TagErrors>({})

  const create = useMutation({
    mutationFn: async () => {
      const { input, errors: found } = buildTagCreate(values)
      if (Object.keys(found).length > 0) throw Object.assign(new Error("invalid"), { found })
      return api.admin.postTags.create(input)
    },
    onSuccess: (result) => {
      toast.success("Tag created")
      void navigate({ to: "/blog/tags/$tagId", params: { tagId: result.publicId } })
    },
    onError: (error) => {
      const found = (error as { found?: TagErrors }).found
      setErrors(found ?? { form: toApiError(error).message })
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <Container>
        <Heading level="h1">New tag</Heading>
      </Container>
      <TagForm
        mode="create"
        values={values}
        errors={errors}
        canSave={can("pages:write")}
        pending={create.isPending}
        onChange={setValues}
        onSubmit={() => create.mutate()}
      />
    </div>
  )
}
