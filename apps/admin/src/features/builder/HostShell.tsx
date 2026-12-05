import { ResizableSplit, Tabs, TabsContent, TabsList, TabsTrigger, Text } from "@openmers/ui"
import { Code, LayoutDashboard, type LucideIcon, Store } from "@openmers/ui/icons"
import { useNavigate, useSearch } from "@tanstack/react-router"
import { AdminTab } from "./AdminTab"
import { ChatPanel } from "./ChatPanel"
import { HostTopBar } from "./HostTopBar"
import { DEFAULT_ADMIN_PATH, WORKSPACE_TABS, type WorkspaceTab } from "./hostSearch"
import { StoreTab } from "./StoreTab"

const tabLabels: Record<WorkspaceTab, string> = { store: "Store", admin: "Admin", code: "Code" }
const tabIcons: Record<WorkspaceTab, LucideIcon> = {
  store: Store,
  admin: LayoutDashboard,
  code: Code,
}

// Inactive tabs stay mounted (hidden) so switching tabs keeps each iframe's page and state.
const panelClass = "flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"

/** The admin's single entry: chat on the left, Store / Admin / Code workspace on the right. */
export function HostShell({ sessionId }: { sessionId?: string }) {
  const search = useSearch({ from: "/_host" })
  const navigate = useNavigate()
  const tab = search.tab ?? "store"

  function selectTab(value: string) {
    const next = WORKSPACE_TABS.find((item) => item === value)
    if (next) void navigate({ to: ".", search: (prev) => ({ ...prev, tab: next }), replace: true })
  }

  const workspace = (
    <Tabs value={tab} onValueChange={selectTab} className="flex min-h-0 flex-1 flex-col">
      <TabsList aria-label="Workspace" className="border-b px-3 py-2">
        {WORKSPACE_TABS.map((item) => {
          const Icon = tabIcons[item]
          return (
            <TabsTrigger key={item} value={item} className="gap-1.5">
              <Icon aria-hidden className="size-4" />
              {tabLabels[item]}
            </TabsTrigger>
          )
        })}
      </TabsList>
      <TabsContent value="store" forceMount className={panelClass}>
        <StoreTab />
      </TabsContent>
      <TabsContent value="admin" forceMount className={panelClass}>
        <AdminTab initialPath={search.path ?? DEFAULT_ADMIN_PATH} />
      </TabsContent>
      <TabsContent value="code" className={panelClass}>
        <div className="flex flex-1 items-center justify-center p-6">
          <Text size="small" className="text-muted-foreground">
            Connect a theme repository to browse and edit its code here.
          </Text>
        </div>
      </TabsContent>
    </Tabs>
  )

  return (
    <div className="flex h-screen flex-col bg-background">
      <HostTopBar />
      <ResizableSplit
        className="flex-1"
        defaultSize={35}
        handleLabel="Resize chat and workspace"
        start={<ChatPanel sessionId={sessionId} />}
        end={workspace}
      />
    </div>
  )
}
