import { LEGAL_TEMPLATES } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.pages.legalTemplates`: static starter drafts. */
export const legalTemplatesRoute = base.admin.pages.legalTemplates.handler(() => [
  ...LEGAL_TEMPLATES,
])
