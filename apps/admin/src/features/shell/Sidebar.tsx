import { cn, Input, Kbd, Text, Tooltip } from "@openmers/ui"
import { ChevronLeft, Search, Settings } from "@openmers/ui/icons"
import { Link, useMatchRoute } from "@tanstack/react-router"
import { Fragment, useState } from "react"
import { type NavItem, navItems, SETTINGS_GROUP } from "../../lib/nav"
import { usePermissions } from "../../lib/permissions"

const isSettings = (item: NavItem) => item.group === SETTINGS_GROUP

/** True when the current route is one of the Settings entries (or below one). */
export function useInSettings() {
  const matchRoute = useMatchRoute()
  return navItems.some((item) => isSettings(item) && !!matchRoute({ to: item.to, fuzzy: true }))
}

const railLink =
  "txt-compact-small-plus flex items-center gap-2 rounded-lg px-2 py-1.5 text-nav-foreground hover:bg-nav-hover data-[status=active]:bg-nav-active data-[status=active]:text-fg-on-color"

// Inactive rail icons stay faded while the Settings panel is open.
const railDim = "text-nav-muted hover:text-fg-on-color"

// Dark flyout shown beside the icon rail on hover.
const railTip =
  "txt-compact-small-plus rounded-xl border border-nav-active bg-nav px-3 py-2 text-fg-on-color"

/** Dark main sidebar; collapses to an icon rail while a Settings screen is open. */
export function Sidebar() {
  const { can } = usePermissions()
  const collapsed = useInSettings()
  const shown = navItems.filter((item) => can(item.permission))
  const main = shown.filter((item) => !isSettings(item))
  const firstSetting = shown.find(isSettings)
  const label = cn(collapsed && "sr-only")
  return (
    <nav
      aria-label="Main"
      className={cn(
        "flex shrink-0 flex-col gap-1 bg-nav p-2 text-nav-foreground",
        collapsed ? "w-15 border-r border-nav-hover" : "w-55",
      )}
    >
      <Text size="small" weight="plus" className={cn("px-2 py-2 text-fg-on-color", label)}>
        OpenMers
      </Text>
      {/* shortcut: there is no command palette yet, so this only shows the shortcut; wire it up once one exists. */}
      <button
        type="button"
        aria-label="Search"
        className="txt-compact-small mb-2 flex items-center gap-2 rounded-lg bg-nav-hover px-2 py-1.5 text-nav-muted hover:bg-nav-active"
      >
        <Search />
        <span className={cn("flex-1 text-left", label)}>Search</span>
        <Kbd className={cn("border-transparent bg-nav-hover text-nav-muted", label)}>Ctrl K</Kbd>
      </button>
      {main.map((item, index) => (
        <Fragment key={item.to}>
          {item.group && item.group !== main[index - 1]?.group ? (
            <Text
              size="xsmall"
              weight="plus"
              className={cn("px-2 pt-4 pb-1 text-nav-muted", label)}
            >
              {item.group}
            </Text>
          ) : null}
          <Tooltip
            content={item.label}
            side="right"
            className={railTip}
            disabled={!collapsed}
            asChild
          >
            <Link
              to={item.to}
              activeOptions={{ exact: item.to === "/" }}
              className={cn(railLink, collapsed && railDim)}
            >
              {item.icon ? <item.icon /> : null}
              <span className={label}>{item.label}</span>
            </Link>
          </Tooltip>
        </Fragment>
      ))}
      {firstSetting ? (
        <Tooltip
          content={SETTINGS_GROUP}
          side="right"
          className={railTip}
          disabled={!collapsed}
          asChild
        >
          <Link
            to={firstSetting.to}
            className={cn("mt-auto", railLink, collapsed && "bg-nav-active text-fg-on-color")}
          >
            <Settings />
            <span className={label}>{SETTINGS_GROUP}</span>
          </Link>
        </Tooltip>
      ) : null}
    </nav>
  )
}

/** Second panel listing the Settings entries; rendered only while a Settings screen is open. */
export function SettingsNav() {
  const { can } = usePermissions()
  const [filter, setFilter] = useState("")
  const needle = filter.trim().toLowerCase()
  const items = navItems.filter(
    (item) => isSettings(item) && can(item.permission) && item.label.toLowerCase().includes(needle),
  )
  return (
    <nav
      aria-label={SETTINGS_GROUP}
      className="flex w-60 shrink-0 flex-col gap-1 overflow-y-auto bg-nav p-2 text-nav-foreground"
    >
      <Link
        to="/home"
        aria-label="Back to home"
        className="txt-compact-medium-plus flex items-center gap-2 rounded-lg px-2 py-2 text-fg-on-color hover:bg-nav-hover"
      >
        <ChevronLeft />
        {SETTINGS_GROUP}
      </Link>
      <div className="mb-2">
        <Input
          type="search"
          size="small"
          className="border-transparent bg-nav-hover text-fg-on-color placeholder:text-nav-muted"
          aria-label="Filter settings"
          placeholder="Search settings"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      </div>
      {items.map((item) => (
        <Link key={item.to} to={item.to} className={railLink}>
          {item.icon ? <item.icon /> : null}
          {item.label}
        </Link>
      ))}
    </nav>
  )
}
