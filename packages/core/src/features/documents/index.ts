export { buildDocument, buildReturnLabel } from "./buildDocument"
export {
  type GeneratedDocument,
  generateDocument,
} from "./generate/generateDocument"
export { generatePackingSlips, orderForBatch } from "./generate/generatePackingSlips"
export { type DocumentLang, documentLang, type Labels, labelsFor } from "./labels"
export type { ReturnLabelInput } from "./render/returnLabel"
export {
  type DocumentInput,
  type DocumentKind,
  type DocumentResult,
  documentKinds,
} from "./types"
