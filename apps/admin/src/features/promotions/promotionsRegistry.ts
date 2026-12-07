// Describes the built-in promotion condition and action registries in `core` for the form editors.
// The contract only validates `{ code, args }` shapes; the API validates `args` against these.

export type RuleFieldKind = "int" | "intList" | "bool"

export type RuleFieldDef = {
  name: string
  label: string
  kind: RuleFieldKind
  optional?: boolean
  min?: number
  max?: number
  hint?: string
  /** Checked value for an optional boolean argument. */
  defaultValue?: boolean
}

export type RuleDef = {
  code: string
  label: string
  description: string
  fields: RuleFieldDef[]
}

const productFilters: RuleFieldDef[] = [
  {
    name: "productIds",
    label: "Product IDs",
    kind: "intList",
    optional: true,
    hint: "Comma separated",
  },
  {
    name: "variantIds",
    label: "Variant IDs",
    kind: "intList",
    optional: true,
    hint: "Comma separated",
  },
  {
    name: "collectionIds",
    label: "Collection IDs",
    kind: "intList",
    optional: true,
    hint: "Comma separated",
  },
]

const percentField: RuleFieldDef = {
  name: "bp",
  label: "Percent (basis points)",
  kind: "int",
  min: 1,
  max: 10_000,
  hint: "10000 = 100%",
}

const amountField: RuleFieldDef = {
  name: "amount",
  label: "Amount (minor units)",
  kind: "int",
  min: 1,
}

export const CONDITION_DEFS: RuleDef[] = [
  {
    code: "minAmount",
    label: "Minimum amount",
    description: "The eligible subtotal is at least this amount.",
    fields: [{ ...amountField, min: 0 }],
  },
  {
    code: "containsProducts",
    label: "Contains products",
    description: "The cart contains matching products, variants or collections.",
    fields: [
      ...productFilters,
      { name: "minQuantity", label: "Minimum quantity", kind: "int", optional: true, min: 1 },
    ],
  },
  {
    code: "customerGroup",
    label: "Customer group",
    description: "The customer is in at least one of the groups.",
    fields: [
      { name: "groupIds", label: "Group IDs", kind: "intList", min: 1, hint: "Comma separated" },
    ],
  },
  {
    code: "company",
    label: "Company",
    description: "The cart belongs to one of the companies.",
    fields: [
      {
        name: "companyIds",
        label: "Company IDs",
        kind: "intList",
        min: 1,
        hint: "Comma separated",
      },
    ],
  },
  {
    code: "personalized",
    label: "Personalized line",
    description: "The cart has, or has no, personalized line.",
    fields: [
      { name: "required", label: "Require a personalized line", kind: "bool", defaultValue: true },
    ],
  },
  {
    code: "firstOrder",
    label: "First order",
    description: "The customer has not ordered before.",
    fields: [],
  },
]

export const ACTION_DEFS: RuleDef[] = [
  {
    code: "linePercent",
    label: "Line percentage",
    description: "Percent off the amount of matching lines.",
    fields: [...productFilters, percentField],
  },
  {
    code: "lineAmount",
    label: "Line amount",
    description: "Amount off each matching unit.",
    fields: [...productFilters, { ...amountField }],
  },
  {
    code: "orderAmount",
    label: "Order amount",
    description: "Amount off the order, spread across its lines.",
    fields: [{ ...amountField }],
  },
  {
    code: "shippingPercent",
    label: "Shipping percentage",
    description: "Percent off the shipping fee.",
    fields: [{ ...percentField }],
  },
]
