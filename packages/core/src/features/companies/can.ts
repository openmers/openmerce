import { type CompanyAbility, type CompanyRole, ROLE_ABILITIES } from "./roles"

export function can(role: CompanyRole, ability: CompanyAbility): boolean {
  return ROLE_ABILITIES[role].includes(ability)
}
