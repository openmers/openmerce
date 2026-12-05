// Shared seed helpers (channel, admin user, customer). They live in `@openmers/test-utils` so
// `apps/api` tests and the integration projects import the same code; this module keeps the
// roadmap's `integration-tests/helpers` entry point working.
export {
  createAdminUser,
  createChannel,
  createCustomer,
  type SeedAdminRole,
  type SeedAdminUser,
  type SeedAdminUserInput,
  type SeedChannelInput,
  type SeedCustomerInput,
} from "../../packages/test-utils/src/seed"
