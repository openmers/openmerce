import { Container, Heading, toast } from "@openmers/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { RoleForm } from "./RoleForm"
import {
  buildCreate,
  emptyRole,
  type FieldErrors,
  type RoleCreateInput,
  type RoleFormValues,
} from "./rolesForm"

/** New role; `create` carries the initial permission set in the same call. */
export function RoleCreate() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const [values, setValues] = useState<RoleFormValues>(emptyRole)
  const [errors, setErrors] = useState<FieldErrors>({})
  const permissions = useQuery({
    ...rpc.admin.roles.permissions.queryOptions(),
    enabled: can("roles:read"),
  })

  const create = useMutation({
    mutationFn: (input: RoleCreateInput) => rpc.admin.roles.create(input),
    onSuccess: (result) => {
      toast.success("Role created")
      void navigate({ to: "/settings/roles/$roleId", params: { roleId: result.publicId } })
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  function submit() {
    const { input, errors: found } = buildCreate(values)
    setErrors(found)
    if (Object.keys(found).length === 0) create.mutate(input)
  }

  return (
    <div className="flex flex-col gap-4">
      <Container>
        <Heading level="h1">New role</Heading>
      </Container>
      <RoleForm
        mode="create"
        values={values}
        errors={errors}
        canSave={can("roles:write")}
        isSystem={false}
        pending={create.isPending}
        permissions={permissions.data ?? []}
        permissionsError={permissions.error ? toApiError(permissions.error).message : null}
        onChange={setValues}
        onSubmit={submit}
      />
    </div>
  )
}
