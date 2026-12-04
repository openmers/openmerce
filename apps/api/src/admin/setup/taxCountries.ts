import { taxPresetCountries } from "@openmers/core"
import { base } from "../../orpc/base"

/** `admin.setup.taxCountries`: preset countries for the setup form (public; setup gate closes it after setup). */
export const setupTaxCountries = base.admin.setup.taxCountries.handler(async () => ({
  taxCountries: taxPresetCountries(),
}))
