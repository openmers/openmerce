import { Alert, Button, Container, Hint, Input, Label, Text, Textarea } from "@openmers/ui"
import type { FormEvent, ReactNode } from "react"
import { PermissionsField } from "./PermissionsField"
import type { FieldErrors, RoleField, RoleFormValues } from "./rolesForm"

function FieldError({ name, errors }: { name: RoleField; errors: FieldErrors }) {
  const error = errors[name]
  if (!error) return null
  return (
    <Hint id={`${name}-error`} variant="error">
      {error}
    </Hint>
  )
}

/** Controlled role fields; the caller validates against the mirrored contract rules. */
export function RoleForm({
  mode,
  values,
  errors,
  canSave,
  isSystem,
  pending,
  permissions,
  permissionsError,
  onChange,
  onSubmit,
  children,
}: {
  mode: "create" | "edit"
  values: RoleFormValues
  errors: FieldErrors
  canSave: boolean
  isSystem: boolean
  pending: boolean
  permissions: string[]
  /** Load failure of the permission list; saving stays blocked so a role is not written without it. */
  permissionsError?: string | null
  onChange: (values: RoleFormValues) => void
  onSubmit: () => void
  children?: ReactNode
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  return (
    <Container>
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}
        <fieldset className="flex flex-col gap-3" disabled={!canSave}>
          <div className="flex flex-col gap-1">
            <Label htmlFor="code">Code</Label>
            <Input
              id="code"
              value={values.code}
              readOnly={mode === "edit"}
              disabled={mode === "edit"}
              aria-invalid={errors.code ? true : undefined}
              aria-describedby={errors.code ? "code-error" : undefined}
              onChange={(event) => onChange({ ...values, code: event.target.value })}
            />
            {mode === "edit" ? (
              <Hint>The code identifies the role and cannot be changed.</Hint>
            ) : null}
            <FieldError name="code" errors={errors} />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              value={values.name}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "name-error" : undefined}
              onChange={(event) => onChange({ ...values, name: event.target.value })}
            />
            <FieldError name="name" errors={errors} />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              value={values.description}
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={errors.description ? "description-error" : undefined}
              onChange={(event) => onChange({ ...values, description: event.target.value })}
            />
            <FieldError name="description" errors={errors} />
          </div>
        </fieldset>

        {isSystem ? (
          <Text size="small">SuperAdmin holds every permission.</Text>
        ) : (
          <fieldset className="flex flex-col gap-2" disabled={!canSave}>
            <Text size="small" weight="plus">
              Permissions
            </Text>
            {permissionsError ? (
              <Alert variant="error">Permissions unavailable: {permissionsError}</Alert>
            ) : null}
            <PermissionsField
              permissions={permissions}
              value={values.permissions}
              disabled={!canSave}
              onChange={(next) => onChange({ ...values, permissions: next })}
            />
          </fieldset>
        )}

        <div className="flex items-center justify-end gap-2">
          {children}
          {canSave ? (
            <Button type="submit" isLoading={pending} disabled={Boolean(permissionsError)}>
              {mode === "create" ? "Create" : "Save"}
            </Button>
          ) : null}
        </div>
      </form>
    </Container>
  )
}
