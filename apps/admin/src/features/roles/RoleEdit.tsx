import { Alert, Container, Heading, Skeleton, toast } from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { rpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import { RoleDelete } from "./RoleDelete"
import { RoleForm } from "./RoleForm"
import {
  buildUpdate,
  type FieldErrors,
  type RoleDetail,
  type RoleFormValues,
  type RoleUpdateInput,
  toValues,
} from "./rolesForm"

type Save = {
  input: RoleUpdateInput
  permissions: string[]
  permissionsChanged: boolean
}

export function RoleEdit({ roleId }: { roleId: string }) {
  const query = useQuery(rpc.admin.roles.get.queryOptions({ input: { publicId: roleId } }))
  if (query.error) return <Alert variant="error">{toApiError(query.error).message}</Alert>
  if (!query.data) return <Skeleton className="h-48 w-full" />
  return <EditForm key={query.data.publicId} role={query.data} />
}

/** Name and description go through `update`; the permission set only when it changed. */
function EditForm({ role }: { role: RoleDetail }) {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const canSave = can("roles:write") && !role.isSystem
  const [base, setBase] = useState(role)
  const [values, setValues] = useState<RoleFormValues>(() => toValues(role))
  const [errors, setErrors] = useState<FieldErrors>({})
  const permissions = useQuery({
    ...rpc.admin.roles.permissions.queryOptions(),
    enabled: can("roles:read"),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: rpc.admin.roles.key() })

  const save = useMutation({
    mutationFn: async ({ input, permissions, permissionsChanged }: Save) => {
      await rpc.admin.roles.update(input)
      if (permissionsChanged) {
        await rpc.admin.roles.setPermissions({ publicId: input.publicId, permissions })
      }
    },
    onSuccess: (_result, { input, permissions }) => {
      setBase((current) => ({
        ...current,
        name: input.patch.name ?? current.name,
        description: input.patch.description ?? null,
        permissions,
      }))
      toast.success("Role saved")
      void refresh()
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  function submit() {
    const built = buildUpdate(base, values)
    setErrors(built.errors)
    if (Object.keys(built.errors).length > 0) return
    save.mutate({
      input: built.input,
      permissions: built.permissions,
      permissionsChanged: built.permissionsChanged,
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <Container className="flex flex-wrap items-center justify-between gap-3">
        <Heading level="h1">{role.name}</Heading>
        {canSave ? <RoleDelete roleId={role.publicId} /> : null}
      </Container>
      <RoleForm
        mode="edit"
        values={values}
        errors={errors}
        canSave={canSave}
        isSystem={role.isSystem}
        pending={save.isPending}
        permissions={permissions.data ?? []}
        permissionsError={permissions.error ? toApiError(permissions.error).message : null}
        onChange={setValues}
        onSubmit={submit}
      />
    </div>
  )
}
