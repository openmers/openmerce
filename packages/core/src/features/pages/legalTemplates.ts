export type LegalTemplate = { key: string; title: string; slug: string; bodyMd: string }

const NOTICE =
  "> DRAFT, NOT LEGAL TEXT. Replace every [bracketed] placeholder and have a qualified lawyer review this page before you publish it.\n\n"

/** Starter drafts for the legal pages a store usually needs; they are suggestions, never published as is. */
export const LEGAL_TEMPLATES: readonly LegalTemplate[] = [
  {
    key: "privacy",
    title: "Privacy policy",
    slug: "privacy-policy",
    bodyMd: `${NOTICE}## Who we are\n[Company name, address, contact e-mail]\n\n## What we collect\n[Account, order, delivery and payment details; cookies]\n\n## Why and how long\n[Purposes, legal basis, retention periods]\n\n## Who we share it with\n[Payment provider, carriers, e-mail provider]\n\n## Your rights\n[Access, correction, deletion, objection; how to contact us]\n`,
  },
  {
    key: "returns",
    title: "Returns and refunds",
    slug: "returns-and-refunds",
    bodyMd: `${NOTICE}## Return window\n[Number of days from delivery]\n\n## Condition of goods\n[Unused, original packaging, exclusions]\n\n## How to return\n[Steps, return address, who pays shipping]\n\n## Refunds\n[Refund method and how many days after we receive the goods]\n`,
  },
  {
    key: "distance-sales",
    title: "Distance sales agreement",
    slug: "distance-sales-agreement",
    bodyMd: `${NOTICE}## Parties\n[Seller details and buyer details]\n\n## Goods and price\n[Description, total price, taxes, delivery cost]\n\n## Delivery\n[Delivery time and method]\n\n## Right of withdrawal\n[Withdrawal period, how to exercise it, exceptions]\n\n## Disputes\n[Competent authority or court]\n`,
  },
]
