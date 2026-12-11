import {
  Activity,
  BadgeDollarSign,
  Bell,
  Code,
  CreditCard,
  FileText,
  Heart,
  House,
  Inbox,
  Landmark,
  Layers,
  ListFilter,
  type LucideIcon,
  Menu,
  Newspaper,
  Package,
  Percent,
  ScrollText,
  Send,
  ShieldCheck,
  Shuffle,
  Store,
  Tags,
  Truck,
  Undo2,
  UserCog,
  Users,
  Warehouse,
} from "@openmers/ui/icons"

/** Sidebar entry; `permission` hides it when the admin lacks it (the API still enforces). */
/** `group` titles a run of entries; "Settings" entries live in their own panel, not the main sidebar. */
export type NavItem = {
  to: string
  label: string
  permission?: string
  group?: string
  icon?: LucideIcon
}

export const SETTINGS_GROUP = "Settings"

/** Nav registry: core entries; built-in apps append to this list later (extension registry). */
export const navItems: NavItem[] = [
  { to: "/home", label: "Home", icon: House },
  { to: "/products", label: "Products", permission: "products:read", icon: Package },
  { to: "/collections", label: "Collections", permission: "products:read", icon: Layers },
  { to: "/pages", label: "Pages", permission: "pages:read", icon: FileText },
  { to: "/blog", label: "Blog", permission: "pages:read", icon: Newspaper },
  { to: "/blog/tags", label: "Blog tags", permission: "pages:read", icon: Tags },
  { to: "/promotions", label: "Promotions", permission: "promotions:read", icon: Percent },
  { to: "/orders", label: "Orders", permission: "orders:read", icon: Inbox },
  { to: "/reviews", label: "Reviews", permission: "reviews:moderate", icon: Inbox },
  { to: "/customers", label: "Customers", permission: "customers:read", icon: Users },
  {
    to: "/settings/channels",
    label: "Channels",
    permission: "channels:read",
    group: "Settings",
    icon: Store,
  },
  {
    to: "/settings/audit",
    label: "Audit log",
    permission: "audit:read",
    group: "Settings",
    icon: ScrollText,
  },
  {
    to: "/settings/outbox",
    label: "Outbox",
    permission: "outbox:read",
    group: "Settings",
    icon: Send,
  },
  {
    to: "/settings/system",
    label: "System",
    permission: "audit:read",
    group: "Settings",
    icon: Activity,
  },
  {
    to: "/settings/stock",
    label: "Stock",
    permission: "stock:read",
    group: "Settings",
    icon: Warehouse,
  },
  {
    to: "/settings/prices",
    label: "Price lists",
    permission: "prices:read",
    group: "Settings",
    icon: BadgeDollarSign,
  },
  {
    to: "/settings/facets",
    label: "Facets",
    permission: "products:read",
    group: "Settings",
    icon: ListFilter,
  },
  {
    to: "/settings/menus",
    label: "Menus",
    permission: "pages:read",
    group: "Settings",
    icon: Menu,
  },
  {
    to: "/settings/redirects",
    label: "Redirects",
    permission: "settings:read",
    group: "Settings",
    icon: Shuffle,
  },
  {
    to: "/settings/tax",
    label: "Tax",
    permission: "settings:read",
    group: "Settings",
    icon: Landmark,
  },
  {
    to: "/settings/shipping",
    label: "Shipping",
    permission: "settings:read",
    group: "Settings",
    icon: Truck,
  },
  {
    to: "/settings/payments",
    label: "Payments",
    permission: "settings:read",
    group: "Settings",
    icon: CreditCard,
  },
  {
    to: "/settings/returns",
    label: "Returns",
    permission: "settings:read",
    group: "Settings",
    icon: Undo2,
  },
  {
    to: "/settings/wishlist",
    label: "Favourites",
    permission: "settings:read",
    group: "Settings",
    icon: Heart,
  },
  {
    to: "/settings/notifications",
    label: "Notifications",
    permission: "settings:read",
    group: "Settings",
    icon: Bell,
  },
  {
    to: "/settings/roles",
    label: "Roles",
    permission: "roles:read",
    group: "Settings",
    icon: ShieldCheck,
  },
  {
    to: "/settings/admins",
    label: "Admins",
    permission: "admins:read",
    group: "Settings",
    icon: UserCog,
  },
  {
    to: "/settings/api-keys",
    label: "API keys",
    permission: "apiKeys:read",
    group: "Settings",
    icon: Code,
  },
]
