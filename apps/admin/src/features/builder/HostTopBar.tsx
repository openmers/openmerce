import { Button, Text } from "@openmers/ui"
import { ChannelSelector } from "../shell/ChannelSelector"
import { UserMenu } from "../shell/UserMenu"

/** Host-wide bar; embedded admin screens hide their own because this one is always visible. */
export function HostTopBar() {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b px-4">
      <div className="flex items-center gap-3">
        {/* shortcut: no store name in the API yet; show it once store settings exist. */}
        <Text size="small" weight="plus">
          OpenMers
        </Text>
        <ChannelSelector />
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" size="small" variant="transparent" disabled>
          GitHub
        </Button>
        <Button type="button" size="small" disabled>
          Publish
        </Button>
        <UserMenu />
      </div>
    </header>
  )
}
