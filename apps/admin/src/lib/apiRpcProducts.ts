import { client, procedure } from "./apiRpcShared"

const products = client.admin.products
const themes = client.admin.themes
const apps = client.admin.apps
const onboarding = client.admin.onboarding

export const productsRpc = {
  me: procedure(["admin", "me"], client.admin.me),
  products: {
    key: () => [["admin", "products"]],
    list: procedure(["admin", "products", "list"], products.list),
    get: procedure(["admin", "products", "get"], products.get),
    create: procedure(["admin", "products", "create"], products.create),
    createMany: procedure(["admin", "products", "createMany"], products.createMany),
    upsertMany: procedure(["admin", "products", "upsertMany"], products.upsertMany),
    importCsv: procedure(["admin", "products", "importCsv"], products.importCsv),
    update: procedure(["admin", "products", "update"], products.update),
    duplicate: procedure(["admin", "products", "duplicate"], products.duplicate),
    delete: procedure(["admin", "products", "delete"], products.delete),
    deleteMany: procedure(["admin", "products", "deleteMany"], products.deleteMany),
    variants: {
      create: procedure(["admin", "products", "variants", "create"], products.variants.create),
      update: procedure(["admin", "products", "variants", "update"], products.variants.update),
      remove: procedure(["admin", "products", "variants", "remove"], products.variants.remove),
      changeUnitFactor: procedure(
        ["admin", "products", "variants", "changeUnitFactor"],
        products.variants.changeUnitFactor,
      ),
    },
    digital: {
      list: procedure(["admin", "products", "digital", "list"], products.digital.list),
      attach: procedure(["admin", "products", "digital", "attach"], products.digital.attach),
      remove: procedure(["admin", "products", "digital", "remove"], products.digital.remove),
    },
  },
  themes: {
    key: () => [["admin", "themes"]],
    state: procedure(["admin", "themes", "state"], themes.state),
    saveDraftSettings: procedure(
      ["admin", "themes", "saveDraftSettings"],
      themes.saveDraftSettings,
    ),
    publishSettings: procedure(["admin", "themes", "publishSettings"], themes.publishSettings),
    publishBuild: procedure(["admin", "themes", "publishBuild"], themes.publishBuild),
    rollback: procedure(["admin", "themes", "rollback"], themes.rollback),
  },
  apps: {
    key: () => [["admin", "apps"]],
    list: procedure(["admin", "apps", "list"], apps.list),
    installPrivate: procedure(["admin", "apps", "installPrivate"], apps.installPrivate),
    uninstall: procedure(["admin", "apps", "uninstall"], apps.uninstall),
    sessionToken: procedure(["admin", "apps", "sessionToken"], apps.sessionToken),
    resumeWebhooks: procedure(["admin", "apps", "resumeWebhooks"], apps.resumeWebhooks),
  },
  onboarding: {
    key: () => [["admin", "onboarding"]],
    checklist: procedure(["admin", "onboarding", "checklist"], onboarding.checklist),
  },
}
