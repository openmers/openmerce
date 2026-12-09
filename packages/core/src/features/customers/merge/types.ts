export type MergeCustomerProfile = {
  id: string
  email: string
  firstName: string | null
  lastName: string | null
  state: string
  emailVerified: boolean
}

/** Rows on the source customer a merge would move/point at the target (raw, before dedupe). */
export type MergeRowCounts = {
  orders: number
  carts: number
  addresses: number
  groupMemberships: number
  tags: number
  notes: number
  consents: number
  channelLinks: number
}

export type MergeConflicts = {
  /** Source tags that already exist on the target (they would dedupe). */
  duplicateTags: string[]
  /** Source group memberships already present on the target (they would dedupe). */
  duplicateGroupMemberships: number
  addressesAfterMerge: number
  addressLimitExceeded: boolean
  emailVerifiedDiffers: boolean
  /** Orders of either customer in channels the acting admin cannot see; details are never exposed. */
  hiddenChannelOrders: number
}

export type MergePreview = {
  keep: MergeCustomerProfile
  merge: MergeCustomerProfile
  counts: MergeRowCounts
  conflicts: MergeConflicts
  canMerge: boolean
  blockers: string[]
}

export type MergePreviewInput = {
  keepPublicId: string
  mergePublicId: string
  channelId: number
}
