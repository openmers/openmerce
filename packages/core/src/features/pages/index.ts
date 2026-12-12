export { createPage } from "./createPage"
export { deletePage } from "./deletePage"
export { duplicatePage } from "./duplicatePage"
export { getPage } from "./getPage"
export {
  getLegalRoleAssignment,
  type LegalRoleAssignment,
  setLegalRoleAssignment,
} from "./legal/legalRoleAssignment"
export {
  LEGAL_PAGE_ROLES,
  LEGAL_PAGES_KEY,
  type LegalPageRole,
  type LegalPagesSetting,
  type LegalPageVersion,
  type LegalPageVersions,
  type LegalSnapshotCtx,
  legalPagesSchema,
  legalSnapshot,
  resolveLegalPages,
} from "./legal/legalRoles"
export { getShopLegalPages, type ShopLegalPageLink } from "./legal/shopLegalPages"
export { LEGAL_TEMPLATES, type LegalTemplate } from "./legalTemplates"
export { listPages, PAGE_PAGE_DEFAULT, PAGE_PAGE_MAX } from "./listPages"
export { setPageChannels } from "./setPageChannels"
export type {
  CreatePageInput,
  PageAdminCtx,
  PageDetail,
  PageListItem,
  PagePatch,
  PageStatus,
  PageTranslation,
  PageTranslationInput,
  SetPageChannelsInput,
  UpdatePageInput,
} from "./types"
export { PageError } from "./types"
export { updatePage } from "./updatePage"
