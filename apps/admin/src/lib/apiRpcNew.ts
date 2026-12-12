import { client, procedure } from "./apiRpcShared"

const customers = client.admin.customers
const media = client.admin.media
const channels = client.admin.channels
const outbox = client.admin.outbox
const audit = client.admin.audit
const system = client.admin.system
const admins = client.admin.admins
const invites = client.admin.invites
const roles = client.admin.roles
const apiKeys = client.admin.apiKeys
const notifications = client.admin.notifications
const wishlist = client.admin.wishlist
const reviews = client.admin.reviews
const backInStock = client.admin.backInStock
const carts = client.admin.carts

export const newRpc = {
  customers: {
    key: () => [["admin", "customers"]],
    list: procedure(["admin", "customers", "list"], customers.list),
    get: procedure(["admin", "customers", "get"], customers.get),
    mergePreview: procedure(["admin", "customers", "mergePreview"], customers.mergePreview),
    merge: procedure(["admin", "customers", "merge"], customers.merge),
    anonymize: procedure(["admin", "customers", "anonymize"], customers.anonymize),
    clearBounce: procedure(["admin", "customers", "clearBounce"], customers.clearBounce),
    disable: procedure(["admin", "customers", "disable"], customers.disable),
    enable: procedure(["admin", "customers", "enable"], customers.enable),
    setLegalHold: procedure(["admin", "customers", "setLegalHold"], customers.setLegalHold),
    exportData: procedure(["admin", "customers", "exportData"], customers.exportData),
    notes: {
      list: procedure(["admin", "customers", "notes", "list"], customers.notes.list),
      add: procedure(["admin", "customers", "notes", "add"], customers.notes.add),
      update: procedure(["admin", "customers", "notes", "update"], customers.notes.update),
      delete: procedure(["admin", "customers", "notes", "delete"], customers.notes.delete),
      pin: procedure(["admin", "customers", "notes", "pin"], customers.notes.pin),
    },
    tags: {
      add: procedure(["admin", "customers", "tags", "add"], customers.tags.add),
      remove: procedure(["admin", "customers", "tags", "remove"], customers.tags.remove),
      list: procedure(["admin", "customers", "tags", "list"], customers.tags.list),
      rename: procedure(["admin", "customers", "tags", "rename"], customers.tags.rename),
      bulk: procedure(["admin", "customers", "tags", "bulk"], customers.tags.bulk),
    },
  },
  media: {
    key: () => [["admin", "media"]],
    create: procedure(["admin", "media", "create"], media.create),
    confirm: procedure(["admin", "media", "confirm"], media.confirm),
    list: procedure(["admin", "media", "list"], media.list),
    delete: procedure(["admin", "media", "delete"], media.delete),
  },
  channels: {
    key: () => [["admin", "channels"]],
    list: procedure(["admin", "channels", "list"], channels.list),
    get: procedure(["admin", "channels", "get"], channels.get),
    update: procedure(["admin", "channels", "update"], channels.update),
    domains: {
      add: procedure(["admin", "channels", "domains", "add"], channels.domains.add),
      remove: procedure(["admin", "channels", "domains", "remove"], channels.domains.remove),
      setPrimary: procedure(
        ["admin", "channels", "domains", "setPrimary"],
        channels.domains.setPrimary,
      ),
    },
  },
  outbox: {
    key: () => [["admin", "outbox"]],
    list: procedure(["admin", "outbox", "list"], outbox.list),
    listDead: procedure(["admin", "outbox", "listDead"], outbox.listDead),
    requeue: procedure(["admin", "outbox", "requeue"], outbox.requeue),
  },
  audit: {
    key: () => [["admin", "audit"]],
    list: procedure(["admin", "audit", "list"], audit.list),
  },
  system: {
    key: () => [["admin", "system"]],
    status: procedure(["admin", "system", "status"], system.status),
  },
  admins: {
    key: () => [["admin", "admins"]],
    list: procedure(["admin", "admins", "list"], admins.list),
    get: procedure(["admin", "admins", "get"], admins.get),
    assign: procedure(["admin", "admins", "assign"], admins.assign),
    unassign: procedure(["admin", "admins", "unassign"], admins.unassign),
    setStatus: procedure(["admin", "admins", "setStatus"], admins.setStatus),
  },
  invites: {
    key: () => [["admin", "invites"]],
    create: procedure(["admin", "invites", "create"], invites.create),
  },
  roles: {
    key: () => [["admin", "roles"]],
    list: procedure(["admin", "roles", "list"], roles.list),
    get: procedure(["admin", "roles", "get"], roles.get),
    permissions: procedure(["admin", "roles", "permissions"], roles.permissions),
    create: procedure(["admin", "roles", "create"], roles.create),
    update: procedure(["admin", "roles", "update"], roles.update),
    delete: procedure(["admin", "roles", "delete"], roles.delete),
    setPermissions: procedure(["admin", "roles", "setPermissions"], roles.setPermissions),
  },
  apiKeys: {
    key: () => [["admin", "apiKeys"]],
    list: procedure(["admin", "apiKeys", "list"], apiKeys.list),
    create: procedure(["admin", "apiKeys", "create"], apiKeys.create),
    revoke: procedure(["admin", "apiKeys", "revoke"], apiKeys.revoke),
  },
  wishlist: {
    key: () => [["admin", "wishlist"]],
    settings: {
      get: procedure(["admin", "wishlist", "settings", "get"], wishlist.settings.get),
      update: procedure(["admin", "wishlist", "settings", "update"], wishlist.settings.update),
    },
  },
  backInStock: {
    key: () => [["admin", "backInStock"]],
    settings: {
      get: procedure(["admin", "backInStock", "settings", "get"], backInStock.settings.get),
      update: procedure(
        ["admin", "backInStock", "settings", "update"],
        backInStock.settings.update,
      ),
    },
    subscriptions: {
      demand: procedure(
        ["admin", "backInStock", "subscriptions", "demand"],
        backInStock.subscriptions.demand,
      ),
    },
  },
  carts: {
    key: () => [["admin", "carts"]],
    abandonedList: procedure(["admin", "carts", "abandonedList"], carts.abandonedList),
    reminder: {
      get: procedure(["admin", "carts", "reminder", "get"], carts.reminder.get),
      update: procedure(["admin", "carts", "reminder", "update"], carts.reminder.update),
    },
  },
  reviews: {
    key: () => [["admin", "reviews"]],
    settings: {
      get: procedure(["admin", "reviews", "settings", "get"], reviews.settings.get),
      update: procedure(["admin", "reviews", "settings", "update"], reviews.settings.update),
    },
    list: procedure(["admin", "reviews", "list"], reviews.list),
    moderate: procedure(["admin", "reviews", "moderate"], reviews.moderate),
    moderateMany: procedure(["admin", "reviews", "moderateMany"], reviews.moderateMany),
    reply: procedure(["admin", "reviews", "reply"], reviews.reply),
  },
  notifications: {
    key: () => [["admin", "notifications"]],
    list: procedure(["admin", "notifications", "list"], notifications.list),
    templates: {
      get: procedure(["admin", "notifications", "templates", "get"], notifications.templates.get),
      save: procedure(
        ["admin", "notifications", "templates", "save"],
        notifications.templates.save,
      ),
      reset: procedure(
        ["admin", "notifications", "templates", "reset"],
        notifications.templates.reset,
      ),
    },
    preview: procedure(["admin", "notifications", "preview"], notifications.preview),
    testSend: procedure(["admin", "notifications", "testSend"], notifications.testSend),
    settings: {
      update: procedure(
        ["admin", "notifications", "settings", "update"],
        notifications.settings.update,
      ),
    },
  },
}
