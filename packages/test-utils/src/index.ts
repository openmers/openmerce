// Counterpart of the upstream integration test runner: same test body, fresh database per target.
// Only the SQLite target exists for now (runner.ts); D1 and Platform (item 5) come later.
export { type CapturedLogs, captureLogs } from "./captureLogs"
export { TEST_D1_MAX_PARAMS, withD1ParamLimit } from "./d1ParamLimit"
export {
  FAKE_SIGNATURE_HEADER,
  type FakeRefundMode,
  fakePaymentHandler,
} from "./fakePaymentHandler"
export { loadMigrations, type Migration } from "./migrations"
export { assertNoFullScan, type PlannedQuery } from "./queryPlan/assertNoFullScan"
export { parseQueryPlan, type QueryPlanRow } from "./queryPlan/parseQueryPlan"
export { expectExactlyOneWinner } from "./race"
export {
  countRoundTrips,
  expectRoundTrips,
  type RoundTripCounter,
} from "./roundTrips"
export { describeOnTargets } from "./runner"
export {
  createAdminUser,
  createChannel,
  createCustomer,
  type SeedAdminRole,
  type SeedAdminUser,
  type SeedAdminUserInput,
  type SeedChannelInput,
  type SeedCustomerInput,
  type SeedProductsInput,
  type SeedProductsResult,
  seedProducts,
} from "./seed"
export { openTestDb, type TestDbFile } from "./sqlite"
export { gif, jpeg, png, webpExtended, webpLossless, webpLossy } from "./testImages"
