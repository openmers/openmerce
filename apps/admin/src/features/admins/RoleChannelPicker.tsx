import { Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@openmers/ui"
import {
  type ChannelOption,
  EVERYWHERE,
  fromChannelValue,
  type RoleOption,
  toChannelValue,
} from "./adminsForm"

/** Role and channel pickers; a `null` channel is the "Everywhere" option. */
export function RoleChannelPicker({
  idPrefix,
  roleId,
  channelId,
  roles,
  channels,
  disabled,
  onChange,
}: {
  idPrefix: string
  roleId: string
  channelId: string | null
  roles: RoleOption[]
  channels: ChannelOption[]
  disabled: boolean
  onChange: (next: { roleId: string; channelId: string | null }) => void
}) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idPrefix}-role`}>Role</Label>
        <Select
          value={roleId === "" ? undefined : roleId}
          onValueChange={(value) => onChange({ roleId: value, channelId })}
          disabled={disabled || roles.length === 0}
        >
          <SelectTrigger id={`${idPrefix}-role`} className="w-48">
            <SelectValue placeholder="Select role" />
          </SelectTrigger>
          <SelectContent>
            {roles.map((role) => (
              <SelectItem key={role.publicId} value={role.publicId}>
                {role.code}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idPrefix}-channel`}>Channel</Label>
        <Select
          value={toChannelValue(channelId)}
          onValueChange={(value) => onChange({ roleId, channelId: fromChannelValue(value) })}
          disabled={disabled || channels.length === 0}
        >
          <SelectTrigger id={`${idPrefix}-channel`} className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EVERYWHERE}>Everywhere</SelectItem>
            {channels.map((channel) => (
              <SelectItem key={channel.id} value={channel.id}>
                {channel.code}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}
