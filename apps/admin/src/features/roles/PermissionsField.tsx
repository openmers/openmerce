import { Checkbox, Text } from "@openmers/ui"
import { groupPermissions } from "./rolesForm"

/** Permission checkboxes grouped by their prefix; the code is the accessible name. */
export function PermissionsField({
  permissions,
  value,
  disabled,
  onChange,
}: {
  permissions: string[]
  value: string[]
  disabled: boolean
  onChange: (permissions: string[]) => void
}) {
  const groups = groupPermissions(permissions)

  function toggle(permission: string, checked: boolean) {
    onChange(checked ? [...value, permission] : value.filter((item) => item !== permission))
  }

  if (groups.length === 0) {
    return (
      <Text size="small" className="text-muted-foreground">
        No permissions available.
      </Text>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <div key={group.prefix} className="flex flex-col gap-2">
          <Text size="small" weight="plus">
            {group.prefix}
          </Text>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {group.permissions.map((permission) => (
              <div key={permission} className="flex items-center gap-2">
                <Checkbox
                  checked={value.includes(permission)}
                  disabled={disabled}
                  aria-label={permission}
                  onCheckedChange={(checked) => toggle(permission, checked)}
                />
                <Text size="small">{permission}</Text>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
