import {
  Alert,
  Button,
  FocusModal,
  FocusModalBody,
  FocusModalClose,
  FocusModalContent,
  FocusModalDescription,
  FocusModalFooter,
  FocusModalHeader,
  FocusModalTitle,
  Hint,
  Input,
  Label,
  toast,
} from "@openmers/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { type FormEvent, useRef, useState } from "react"
import { api, orpc } from "../../lib/api"
import { toApiError } from "../../lib/apiError"
import { usePermissions } from "../../lib/permissions"
import {
  buildInvite,
  emptyInvite,
  type InviteErrors,
  type InviteInput,
  type InviteValues,
} from "./adminsForm"
import { RoleChannelPicker } from "./RoleChannelPicker"

/** Invites an admin by email with optional initial role assignments. */
export function InviteAdmin() {
  const queryClient = useQueryClient()
  const { can } = usePermissions()
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState<InviteValues>(emptyInvite)
  const [errors, setErrors] = useState<InviteErrors>({})
  const nextRowId = useRef(1)
  const roles = useQuery({
    ...orpc.admin.roles.list.queryOptions(),
    enabled: open && can("roles:read"),
  })
  const channels = useQuery({
    ...orpc.admin.channels.list.queryOptions(),
    enabled: open && can("channels:read"),
  })

  const create = useMutation({
    mutationFn: (input: InviteInput) => api.admin.invites.create(input),
    onSuccess: () => {
      toast.success("Invite sent")
      setValues(emptyInvite)
      setErrors({})
      setOpen(false)
      void queryClient.invalidateQueries({ queryKey: orpc.admin.admins.key() })
    },
    onError: (error) => setErrors({ form: toApiError(error).message }),
  })

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const built = buildInvite(values)
    setErrors(built.errors)
    if (Object.keys(built.errors).length === 0) create.mutate(built.input)
  }

  function addRow() {
    setValues((current) => ({
      ...current,
      assignments: [
        ...current.assignments,
        { id: nextRowId.current++, roleId: "", channelId: null },
      ],
    }))
  }

  function removeRow(index: number) {
    setValues((current) => ({
      ...current,
      assignments: current.assignments.filter((_, at) => at !== index),
    }))
  }

  return (
    <>
      <Button
        size="small"
        variant="secondary"
        className="ml-auto"
        onClick={() => {
          setValues(emptyInvite)
          setErrors({})
          setOpen(true)
        }}
      >
        Invite admin
      </Button>
      <FocusModal open={open} onOpenChange={setOpen}>
        <FocusModalContent>
          <form onSubmit={submit} noValidate>
            <FocusModalHeader>
              <FocusModalTitle>Invite admin</FocusModalTitle>
            </FocusModalHeader>
            <FocusModalBody className="flex flex-col gap-3">
              <FocusModalDescription>
                The invitee sets their first password from the emailed link.
              </FocusModalDescription>
              {errors.form ? <Alert variant="error">{errors.form}</Alert> : null}

              <div className="flex flex-col gap-1">
                <Label htmlFor="invite-email">Email</Label>
                <Input
                  id="invite-email"
                  type="email"
                  value={values.email}
                  aria-invalid={errors.email ? true : undefined}
                  aria-describedby={errors.email ? "invite-email-error" : undefined}
                  onChange={(event) => setValues({ ...values, email: event.target.value })}
                />
                {errors.email ? (
                  <Hint id="invite-email-error" variant="error">
                    {errors.email}
                  </Hint>
                ) : null}
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="invite-name">Name</Label>
                <Input
                  id="invite-name"
                  value={values.name}
                  aria-invalid={errors.name ? true : undefined}
                  aria-describedby={errors.name ? "invite-name-error" : undefined}
                  onChange={(event) => setValues({ ...values, name: event.target.value })}
                />
                {errors.name ? (
                  <Hint id="invite-name-error" variant="error">
                    {errors.name}
                  </Hint>
                ) : (
                  <Hint>Optional; the email local part is used when omitted.</Hint>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <Label>Initial assignments</Label>
                {values.assignments.map((assignment, index) => (
                  <div key={assignment.id} className="flex flex-wrap items-end gap-2">
                    <RoleChannelPicker
                      idPrefix={`invite-${index}`}
                      roleId={assignment.roleId}
                      channelId={assignment.channelId}
                      roles={roles.data ?? []}
                      channels={channels.data ?? []}
                      disabled={create.isPending}
                      onChange={(next) =>
                        setValues((current) => ({
                          ...current,
                          assignments: current.assignments.map((item, at) =>
                            at === index ? { ...next, id: item.id } : item,
                          ),
                        }))
                      }
                    />
                    <Button
                      type="button"
                      size="small"
                      variant="secondary"
                      onClick={() => removeRow(index)}
                    >
                      Remove
                    </Button>
                  </div>
                ))}
                {errors.assignments ? (
                  <Hint variant="error">{errors.assignments}</Hint>
                ) : (
                  <Hint>Optional; roles can also be assigned after the invite is accepted.</Hint>
                )}
                <div>
                  <Button type="button" size="small" variant="secondary" onClick={addRow}>
                    Add assignment
                  </Button>
                </div>
              </div>
            </FocusModalBody>
            <FocusModalFooter>
              <FocusModalClose asChild>
                <Button type="button" variant="secondary" disabled={create.isPending}>
                  Cancel
                </Button>
              </FocusModalClose>
              <Button type="submit" isLoading={create.isPending}>
                Send invite
              </Button>
            </FocusModalFooter>
          </form>
        </FocusModalContent>
      </FocusModal>
    </>
  )
}
