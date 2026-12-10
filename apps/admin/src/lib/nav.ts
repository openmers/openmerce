import {
  FileText,
  House,
  Inbox,
  Layers,
  type LucideIcon,
  Newspaper,
  Package,
  Percent,
  Tags,
  Users,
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
  { to: "/customers", label: "Customers", permission: "customers:read", icon: Users },
  { to: "/settings/channels", label: "Channels", permission: "channels:read", group: "Settings" },
  { to: "/settings/audit", label: "Audit log", permission: "audit:read", group: "Settings" },
  { to: "/settings/outbox", label: "Outbox", permission: "outbox:read", group: "Settings" },
  { to: "/settings/system", label: "System", permission: "audit:read", group: "Settings" },
  { to: "/settings/stock", label: "Stock", permission: "stock:read", group: "Settings" },
  { to: "/settings/prices", label: "Price lists", permission: "prices:read", group: "Settings" },
  { to: "/settings/facets", label: "Facets", permission: "products:read", group: "Settings" },
  { to: "/settings/menus", label: "Menus", permission: "pages:read", group: "Settings" },
  { to: "/settings/redirects", label: "Redirects", permission: "settings:read", group: "Settings" },
  { to: "/settings/tax", label: "Tax", permission: "settings:read", group: "Settings" },
  {
    to: "/settings/shipping",
    label: "Shipping",
    permission: "settings:read",
    group: "Settings",
  },
  {
    to: "/settings/payments",
    label: "Payments",
    permission: "settings:read",
    group: "Settings",
  },
  {
    to: "/settings/returns",
    label: "Returns",
    permission: "settings:read",
    group: "Settings",
  },
  {
    to: "/settings/notifications",
    label: "Notifications",
    permission: "settings:read",
    group: "Settings",
  },
  { to: "/settings/roles", label: "Roles", permission: "roles:read", group: "Settings" },
  { to: "/settings/admins", label: "Admins", permission: "admins:read", group: "Settings" },
]
