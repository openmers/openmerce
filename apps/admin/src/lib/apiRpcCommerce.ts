import { client, procedure } from "./apiRpcShared"

const tax = client.admin.tax
const returns = client.admin.returns
const orders = client.admin.orders
const reports = client.admin.reports
const stock = client.admin.stock
const priceLists = client.admin.priceLists
const prices = client.admin.prices
const fulfillments = client.admin.fulfillments
const documents = client.admin.documents
const payments = client.admin.payments

export const commerceRpc = {
  tax: {
    key: () => [["admin", "tax"]],
    categories: {
      key: () => [["admin", "tax", "categories"]],
      list: procedure(["admin", "tax", "categories", "list"], tax.categories.list),
    },
    external: {
      get: procedure(["admin", "tax", "external", "get"], tax.external.get),
      update: procedure(["admin", "tax", "external", "update"], tax.external.update),
    },
    presets: {
      list: procedure(["admin", "tax", "presets", "list"], tax.presets.list),
      use: procedure(["admin", "tax", "presets", "use"], tax.presets.use),
    },
    rates: { set: procedure(["admin", "tax", "rates", "set"], tax.rates.set) },
  },
  returns: {
    key: () => [["admin", "returns"]],
    settings: {
      get: procedure(["admin", "returns", "settings", "get"], returns.settings.get),
      update: procedure(["admin", "returns", "settings", "update"], returns.settings.update),
    },
    list: procedure(["admin", "returns", "list"], returns.list),
    get: procedure(["admin", "returns", "get"], returns.get),
    create: procedure(["admin", "returns", "create"], returns.create),
    approve: procedure(["admin", "returns", "approve"], returns.approve),
    reject: procedure(["admin", "returns", "reject"], returns.reject),
    receive: procedure(["admin", "returns", "receive"], returns.receive),
    setShipment: procedure(["admin", "returns", "setShipment"], returns.setShipment),
  },
  orders: {
    key: () => [["admin", "orders"]],
    list: procedure(["admin", "orders", "list"], orders.list),
    get: procedure(["admin", "orders", "get"], orders.get),
    transition: procedure(["admin", "orders", "transition"], orders.transition),
    cancel: procedure(["admin", "orders", "cancel"], orders.cancel),
    steps: procedure(["admin", "orders", "steps"], orders.steps),
    amendPreview: procedure(["admin", "orders", "amendPreview"], orders.amendPreview),
    amend: procedure(["admin", "orders", "amend"], orders.amend),
    notes: {
      list: procedure(["admin", "orders", "notes", "list"], orders.notes.list),
      add: procedure(["admin", "orders", "notes", "add"], orders.notes.add),
      edit: procedure(["admin", "orders", "notes", "edit"], orders.notes.edit),
      delete: procedure(["admin", "orders", "notes", "delete"], orders.notes.delete),
      pin: procedure(["admin", "orders", "notes", "pin"], orders.notes.pin),
    },
    entitlements: {
      list: procedure(["admin", "orders", "entitlements", "list"], orders.entitlements.list),
    },
  },
  reports: {
    key: () => [["admin", "reports"]],
    overview: procedure(["admin", "reports", "overview"], reports.overview),
    topProducts: procedure(["admin", "reports", "topProducts"], reports.topProducts),
    lowStock: procedure(["admin", "reports", "lowStock"], reports.lowStock),
    topCustomers: procedure(["admin", "reports", "topCustomers"], reports.topCustomers),
    taxSummary: procedure(["admin", "reports", "taxSummary"], reports.taxSummary),
    paymentMethods: procedure(["admin", "reports", "paymentMethods"], reports.paymentMethods),
    newReturning: procedure(["admin", "reports", "newReturning"], reports.newReturning),
    rebuild: procedure(["admin", "reports", "rebuild"], reports.rebuild),
    export: procedure(["admin", "reports", "export"], reports.export),
  },
  stock: {
    key: () => [["admin", "stock"]],
    settings: {
      get: procedure(["admin", "stock", "settings", "get"], stock.settings.get),
      update: procedure(["admin", "stock", "settings", "update"], stock.settings.update),
    },
    locations: {
      key: () => [["admin", "stock", "locations"]],
      list: procedure(["admin", "stock", "locations", "list"], stock.locations.list),
      create: procedure(["admin", "stock", "locations", "create"], stock.locations.create),
    },
    levels: {
      key: () => [["admin", "stock", "levels"]],
      list: procedure(["admin", "stock", "levels", "list"], stock.levels.list),
      get: procedure(["admin", "stock", "levels", "get"], stock.levels.get),
      adjust: procedure(["admin", "stock", "levels", "adjust"], stock.levels.adjust),
      importCsv: procedure(["admin", "stock", "levels", "importCsv"], stock.levels.importCsv),
    },
  },
  priceLists: {
    key: () => [["admin", "priceLists"]],
    list: procedure(["admin", "priceLists", "list"], priceLists.list),
    create: procedure(["admin", "priceLists", "create"], priceLists.create),
    update: procedure(["admin", "priceLists", "update"], priceLists.update),
    duplicate: procedure(["admin", "priceLists", "duplicate"], priceLists.duplicate),
    delete: procedure(["admin", "priceLists", "delete"], priceLists.delete),
  },
  prices: {
    key: () => [["admin", "prices"]],
    get: procedure(["admin", "prices", "get"], prices.get),
    noPrice: procedure(["admin", "prices", "noPrice"], prices.noPrice),
    set: procedure(["admin", "prices", "set"], prices.set),
  },
  fulfillments: {
    key: () => [["admin", "fulfillments"]],
    list: procedure(["admin", "fulfillments", "list"], fulfillments.list),
    create: procedure(["admin", "fulfillments", "create"], fulfillments.create),
    markShipped: procedure(["admin", "fulfillments", "markShipped"], fulfillments.markShipped),
    markDelivered: procedure(
      ["admin", "fulfillments", "markDelivered"],
      fulfillments.markDelivered,
    ),
    cancel: procedure(["admin", "fulfillments", "cancel"], fulfillments.cancel),
  },
  documents: {
    key: () => [["admin", "documents"]],
    get: procedure(["admin", "documents", "get"], documents.get),
    batch: procedure(["admin", "documents", "batch"], documents.batch),
    returnLabel: procedure(["admin", "documents", "returnLabel"], documents.returnLabel),
  },
  payments: {
    key: () => [["admin", "payments"]],
    capture: procedure(["admin", "payments", "capture"], payments.capture),
    refund: procedure(["admin", "payments", "refund"], payments.refund),
    confirmTransfer: procedure(["admin", "payments", "confirmTransfer"], payments.confirmTransfer),
    pendingTransfers: procedure(
      ["admin", "payments", "pendingTransfers"],
      payments.pendingTransfers,
    ),
    methodMismatches: procedure(
      ["admin", "payments", "methodMismatches"],
      payments.methodMismatches,
    ),
  },
}
