import { client, procedure } from "./apiRpcShared"

const menus = client.admin.menus
const pages = client.admin.pages
const posts = client.admin.posts
const redirects = client.admin.redirects
const postTags = client.admin.postTags
const collections = client.admin.collections
const facets = client.admin.facets
const shippingMethods = client.admin.shippingMethods
const paymentMethods = client.admin.paymentMethods
const promotions = client.admin.promotions

export const catalogRpc = {
  menus: {
    key: () => [["admin", "menus"]],
    list: procedure(["admin", "menus", "list"], menus.list),
    get: procedure(["admin", "menus", "get"], menus.get),
    set: procedure(["admin", "menus", "set"], menus.set),
    duplicate: procedure(["admin", "menus", "duplicate"], menus.duplicate),
    delete: procedure(["admin", "menus", "delete"], menus.delete),
  },
  pages: {
    key: () => [["admin", "pages"]],
    list: procedure(["admin", "pages", "list"], pages.list),
    get: procedure(["admin", "pages", "get"], pages.get),
    legalTemplates: procedure(["admin", "pages", "legalTemplates"], pages.legalTemplates),
    legalRoles: {
      get: procedure(["admin", "pages", "legalRoles", "get"], pages.legalRoles.get),
      set: procedure(["admin", "pages", "legalRoles", "set"], pages.legalRoles.set),
    },
    create: procedure(["admin", "pages", "create"], pages.create),
    update: procedure(["admin", "pages", "update"], pages.update),
    duplicate: procedure(["admin", "pages", "duplicate"], pages.duplicate),
    delete: procedure(["admin", "pages", "delete"], pages.delete),
    setChannels: procedure(["admin", "pages", "setChannels"], pages.setChannels),
  },
  posts: {
    key: () => [["admin", "posts"]],
    list: procedure(["admin", "posts", "list"], posts.list),
    get: procedure(["admin", "posts", "get"], posts.get),
    create: procedure(["admin", "posts", "create"], posts.create),
    update: procedure(["admin", "posts", "update"], posts.update),
    duplicate: procedure(["admin", "posts", "duplicate"], posts.duplicate),
    delete: procedure(["admin", "posts", "delete"], posts.delete),
    setChannels: procedure(["admin", "posts", "setChannels"], posts.setChannels),
    setTags: procedure(["admin", "posts", "setTags"], posts.setTags),
  },
  redirects: {
    key: () => [["admin", "redirects"]],
    list: procedure(["admin", "redirects", "list"], redirects.list),
    create: procedure(["admin", "redirects", "create"], redirects.create),
    delete: procedure(["admin", "redirects", "delete"], redirects.delete),
    import: procedure(["admin", "redirects", "import"], redirects.import),
  },
  postTags: {
    key: () => [["admin", "postTags"]],
    list: procedure(["admin", "postTags", "list"], postTags.list),
    get: procedure(["admin", "postTags", "get"], postTags.get),
    create: procedure(["admin", "postTags", "create"], postTags.create),
    update: procedure(["admin", "postTags", "update"], postTags.update),
    delete: procedure(["admin", "postTags", "delete"], postTags.delete),
  },
  collections: {
    key: () => [["admin", "collections"]],
    list: procedure(["admin", "collections", "list"], collections.list),
    get: procedure(["admin", "collections", "get"], collections.get),
    create: procedure(["admin", "collections", "create"], collections.create),
    update: procedure(["admin", "collections", "update"], collections.update),
    duplicate: procedure(["admin", "collections", "duplicate"], collections.duplicate),
    delete: procedure(["admin", "collections", "delete"], collections.delete),
    move: procedure(["admin", "collections", "move"], collections.move),
    setChannels: procedure(["admin", "collections", "setChannels"], collections.setChannels),
    setProducts: procedure(["admin", "collections", "setProducts"], collections.setProducts),
    addProducts: procedure(["admin", "collections", "addProducts"], collections.addProducts),
    removeProducts: procedure(
      ["admin", "collections", "removeProducts"],
      collections.removeProducts,
    ),
  },
  facets: {
    key: () => [["admin", "facets"]],
    list: procedure(["admin", "facets", "list"], facets.list),
    get: procedure(["admin", "facets", "get"], facets.get),
    create: procedure(["admin", "facets", "create"], facets.create),
    update: procedure(["admin", "facets", "update"], facets.update),
    delete: procedure(["admin", "facets", "delete"], facets.delete),
    setChannels: procedure(["admin", "facets", "setChannels"], facets.setChannels),
    values: {
      create: procedure(["admin", "facets", "values", "create"], facets.values.create),
      update: procedure(["admin", "facets", "values", "update"], facets.values.update),
      delete: procedure(["admin", "facets", "values", "delete"], facets.values.delete),
      setChannels: procedure(
        ["admin", "facets", "values", "setChannels"],
        facets.values.setChannels,
      ),
    },
  },
  shippingMethods: {
    key: () => [["admin", "shippingMethods"]],
    list: procedure(["admin", "shippingMethods", "list"], shippingMethods.list),
    get: procedure(["admin", "shippingMethods", "get"], shippingMethods.get),
    create: procedure(["admin", "shippingMethods", "create"], shippingMethods.create),
    update: procedure(["admin", "shippingMethods", "update"], shippingMethods.update),
    duplicate: procedure(["admin", "shippingMethods", "duplicate"], shippingMethods.duplicate),
    delete: procedure(["admin", "shippingMethods", "delete"], shippingMethods.delete),
    setChannels: procedure(
      ["admin", "shippingMethods", "setChannels"],
      shippingMethods.setChannels,
    ),
  },
  paymentMethods: {
    key: () => [["admin", "paymentMethods"]],
    list: procedure(["admin", "paymentMethods", "list"], paymentMethods.list),
    get: procedure(["admin", "paymentMethods", "get"], paymentMethods.get),
    create: procedure(["admin", "paymentMethods", "create"], paymentMethods.create),
    update: procedure(["admin", "paymentMethods", "update"], paymentMethods.update),
    delete: procedure(["admin", "paymentMethods", "delete"], paymentMethods.delete),
    setChannels: procedure(["admin", "paymentMethods", "setChannels"], paymentMethods.setChannels),
  },
  promotions: {
    key: () => [["admin", "promotions"]],
    list: procedure(["admin", "promotions", "list"], promotions.list),
    get: procedure(["admin", "promotions", "get"], promotions.get),
    create: procedure(["admin", "promotions", "create"], promotions.create),
    update: procedure(["admin", "promotions", "update"], promotions.update),
    duplicate: procedure(["admin", "promotions", "duplicate"], promotions.duplicate),
    delete: procedure(["admin", "promotions", "delete"], promotions.delete),
    setChannels: procedure(["admin", "promotions", "setChannels"], promotions.setChannels),
  },
}
