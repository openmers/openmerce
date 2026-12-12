export {
  type AccountAddress,
  type AccountProfile,
  getAccountProfile,
  listAccountAddresses,
} from "./account/getAccount"
export { type LinkedCustomer, linkUserOnVerified } from "./account/linkUserOnVerified"
export { type AddAddressInput, addAddress } from "./addresses/addAddress"
export { type DeleteAddressInput, deleteAddress } from "./addresses/deleteAddress"
export {
  type Address as CustomerAddress,
  type AddressInput as CustomerAddressInput,
  addressSchema,
  addressSchemaFor,
  parseAddress,
} from "./addresses/schemas"
export { type SetDefaultAddressInput, setDefaultAddress } from "./addresses/setDefault"
export { ADDRESS_LIMIT } from "./addresses/statements"
export { type UpdateAddressInput, updateAddress } from "./addresses/updateAddress"
export {
  type AnonymizeCustomerInput,
  anonymizeCustomer,
} from "./admin/anonymizeCustomer"
export {
  type AnonymizeBlockerKind,
  type AnonymizePreconditionResult,
  checkAnonymizePreconditions,
} from "./admin/anonymizePreconditions"
export { type ClearBounceInput, clearBounce } from "./admin/clearBounce"
export {
  type AdminCustomerOrder,
  type AdminCustomerProfile,
  type GetAdminCustomerInput,
  getAdminCustomer,
} from "./admin/getCustomer"
export {
  ADMIN_CUSTOMER_PAGE_MAX,
  type AdminCustomerSummary,
  type ListAdminCustomersInput,
  listAdminCustomers,
  listAdminCustomersQuery,
} from "./admin/listCustomers"
export {
  type CustomerStateAction,
  type SetCustomerStateInput,
  setCustomerState,
} from "./admin/setCustomerState"
export { applyBounce } from "./consents/applyBounce"
export {
  type ConsentPurpose,
  type ConsentSource,
  type CurrentConsent,
  canSendMarketing,
  consentStatements,
  currentConsent,
  customerConsent,
  MARKETING_EMAIL_CONSENT,
  type RecordConsentInput,
  recordConsent,
} from "./consents/recordConsent"
export {
  createUnsubscribeSigner,
  type MarketingUnsubscribe,
  marketingUnsubscribe,
  type UnsubscribeSigner,
  unsubscribe,
  unsubscribeLink,
} from "./consents/unsubscribe"
export {
  cancelDeletion,
  DELETION_WAIT_MS,
  type DeletionRequestInput,
  requestDeletion,
} from "./deletion/requestDeletion"
export { type RetentionSweepInput, retentionSweep } from "./deletion/retentionSweep"
export { type SetLegalHoldInput, setLegalHold } from "./deletion/setLegalHold"
export { normalizeEmail } from "./email/normalizeEmail"
export {
  type UpsertCheckoutCustomerInput,
  type UpsertCheckoutCustomerResult,
  upsertCheckoutCustomer,
} from "./email/upsertCheckoutCustomer"
export {
  type AdminExportCustomerDataInput,
  adminExportCustomerData,
} from "./export/adminExportCustomerData"
export {
  CUSTOMER_EXPORT_LIMITS,
  type CustomerDataExport,
  type ExportCustomerDataInput,
  exportCustomerData,
} from "./export/exportCustomerData"
export {
  type CreateManualGroupInput,
  createManualGroup,
} from "./groups/manual/createManualGroup"
export {
  addGroupMember,
  type GroupMemberInput,
  removeGroupMember,
} from "./groups/manual/membership"
export {
  type CompileRuleOptions,
  type Cond,
  type ConsentCondition,
  type CountCondition,
  type CountryCondition,
  compileRule,
  DAY_MS,
  type DateCondition,
  type FlagCondition,
  type LabelCondition,
  type LeafCondition,
  RULE_MAX_CONDITIONS,
  RULE_MAX_DEPTH,
  type Rule,
  type RuleGroup,
  type SourceCondition,
  type TotalPaidCondition,
  type ValidateRuleResult,
  validateRule,
} from "./groups/smart"
export { type MergeCustomersInput, mergeCustomers } from "./merge/mergeCustomers"
export {
  ADDRESS_LIMIT_BLOCKER,
  type MergeConflicts,
  type MergeCustomerProfile,
  type MergePreview,
  type MergePreviewInput,
  type MergeRowCounts,
  previewMerge,
} from "./merge/previewMerge"
export {
  type AddCustomerNoteInput,
  addCustomerNote,
  type DeleteCustomerNoteInput,
  deleteCustomerNote,
  type EditCustomerNoteInput,
  editCustomerNote,
  normalizeBody,
  type PinCustomerNoteInput,
  pinCustomerNote,
} from "./notes/mutations"
export { type ListCustomerNotesInput, listCustomerNotes } from "./notes/read"
export {
  CUSTOMER_NOTE_EDIT_WINDOW_MS,
  type CustomerNoteCtx,
  CustomerNoteError,
  type CustomerNoteErrorCode,
  type CustomerNoteView,
} from "./notes/types"
export { COMMERCE_GROUP_LIMIT, commerceGroupIds } from "./session/commerceGroupIds"
export {
  BULK_TAG_MAX_CUSTOMERS,
  type BulkTagCustomersInput,
  type BulkTagCustomersResult,
  bulkTagCustomers,
} from "./tags/bulk"
export {
  type AddCustomerTagInput,
  addCustomerTag,
  type CustomerTagCtx,
  type RemoveCustomerTagInput,
  type RenameCustomerTagInput,
  removeCustomerTag,
  renameCustomerTag,
} from "./tags/mutations"
export {
  CUSTOMER_TAG_LIMIT,
  CUSTOMER_TAG_MAX_LENGTH,
  normalizeTag,
} from "./tags/normalize"
export {
  ADMIN_CUSTOMER_TAG_LIMIT,
  type AdminCustomerTag,
  listAdminCustomerTags,
} from "./tags/read"
export {
  type CustomerAdminCtx,
  CustomerError,
  type CustomerErrorCode,
  type CustomersCtx,
} from "./types"
