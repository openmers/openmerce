import { Checkbox, Hint, Text } from "@openmers/ui"

export type ChannelOption = { id: string; code: string }

/** Multi-select over every channel; an empty set means the promotion runs nowhere. */
export function ChannelsField({
  channels,
  value,
  disabled,
  error,
  onChange,
}: {
  channels: ChannelOption[]
  value: string[]
  disabled: boolean
  error?: string
  onChange: (channelIds: string[]) => void
}) {
  function toggle(id: string, checked: boolean) {
    onChange(checked ? [...value, id] : value.filter((current) => current !== id))
  }

  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend className="txt-compact-small-plus text-foreground">Channels</legend>
      <Text size="small" className="text-muted-foreground">
        An empty selection means the promotion runs on no channel.
      </Text>
      {channels.length === 0 ? (
        <Text size="small" className="text-muted-foreground">
          No channels available.
        </Text>
      ) : null}
      <div className="flex flex-wrap gap-4">
        {channels.map((channel) => (
          <div key={channel.id} className="flex items-center gap-2">
            <Checkbox
              checked={value.includes(channel.id)}
              disabled={disabled}
              aria-label={channel.code}
              onCheckedChange={(checked) => toggle(channel.id, checked)}
            />
            <Text size="small">{channel.code}</Text>
          </div>
        ))}
      </div>
      {error ? <Hint variant="error">{error}</Hint> : null}
    </fieldset>
  )
}
