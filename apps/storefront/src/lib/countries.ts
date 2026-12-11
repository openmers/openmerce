// ISO 3166-1 alpha-2 country codes and localized labels for the address forms.

// Space-separated so the file stays compact; parsed below into the canonical code list.
const CODES = [
  "AD AE AF AG AI AL AM AO AQ AR AS AT",
  "AU AW AX AZ BA BB BD BE BF BG BH BI",
  "BJ BL BM BN BO BQ BR BS BT BV BW BY",
  "BZ CA CC CD CF CG CH CI CK CL CM CN",
  "CO CR CU CV CW CX CY CZ DE DJ DK DM",
  "DO DZ EC EE EG EH ER ES ET FI FJ FK",
  "FM FO FR GA GB GD GE GF GG GH GI GL",
  "GM GN GP GQ GR GS GT GU GW GY HK HM",
  "HN HR HT HU ID IE IL IM IN IO IQ IR",
  "IS IT JE JM JO JP KE KG KH KI KM KN",
  "KP KR KW KY KZ LA LB LC LI LK LR LS",
  "LT LU LV LY MA MC MD ME MF MG MH MK",
  "ML MM MN MO MP MQ MR MS MT MU MV MW",
  "MX MY MZ NA NC NE NF NG NI NL NO NP",
  "NR NU NZ OM PA PE PF PG PH PK PL PM",
  "PN PR PS PT PW PY QA RE RO RS RU RW",
  "SA SB SC SD SE SG SH SI SJ SK SL SM",
  "SN SO SR SS ST SV SX SY SZ TC TD TF",
  "TG TH TJ TK TL TM TN TO TR TT TV TW",
  "TZ UA UG UM US UY UZ VA VC VE VG VI",
  "VN VU WF WS YE YT ZA ZM ZW",
].join(" ")

export const COUNTRY_CODES: readonly string[] = CODES.split(" ")

export type CountryOption = { code: string; name: string }

/** Use `lang` only when the runtime supports it; malformed or unknown tags fall back to English. */
function safeLocale(lang: string): string {
  try {
    return Intl.DisplayNames.supportedLocalesOf([lang]).length > 0 ? lang : "en"
  } catch {
    return "en"
  }
}

/** Country codes with names in the page language, sorted by localized name. */
export function countryOptions(lang: string): CountryOption[] {
  const locale = safeLocale(lang)
  const display = new Intl.DisplayNames([locale], { type: "region" })
  const collator = new Intl.Collator(locale)
  return COUNTRY_CODES.map((code) => ({ code, name: display.of(code) ?? code })).sort((a, b) =>
    collator.compare(a.name, b.name),
  )
}
