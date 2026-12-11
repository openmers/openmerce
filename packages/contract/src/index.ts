import { admin } from "./admin"
import { shop } from "./shop"

/**
 * A single contract: web and mobile use the same typed client (`02-api-ve-istek-baglami` §1).
 * `apps/api` Hono routes read these declarations; clients depend on the contract.
 */
export const contract = { shop, admin }

export {
  agentEventSchema,
  channelUpdateInputSchema,
  collectionCreateInputSchema,
  collectionMoveInputSchema,
  collectionSetChannelsInputSchema,
  collectionSetProductsInputSchema,
  collectionUpdateInputSchema,
  pageCreateInputSchema,
  pageSetChannelsInputSchema,
  pageUpdateInputSchema,
  postCreateInputSchema,
  postSetChannelsInputSchema,
  postSetTagsInputSchema,
  postTagCreateInputSchema,
  postTagUpdateInputSchema,
  postUpdateInputSchema,
  productCreateInputSchema,
  productStatusSchema,
  productUpdateInputSchema,
} from "./admin"
export {
  APP_EXTENSION_POINTS,
  APP_SYNC_HOOKS,
  APP_TOOL_MAX_COUNT,
  type AppManifest,
  appAgentToolSchema,
  appManifestSchema,
} from "./apps/manifest"
export * from "./shared"
export { TERMS_CONSENT } from "./shop"
export { admin, shop }
