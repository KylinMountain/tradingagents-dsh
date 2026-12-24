import { analystRoles, DESK_ANALYST_ROLE } from './analysts.mts'
import { researchRoles } from './research.mts'
import { volumePriceRoles } from './volume-price.mts'
import { SMART_MONEY_ROLE } from './smart-money.mts'
import { TRADER_ROLE } from './trader.mts'
import { REVIEWER_ROLE, riskRoles } from './risk.mts'
import type { RoleSpec } from './contract.mts'

export const tradingRoles: readonly RoleSpec[] = [
  ...analystRoles, SMART_MONEY_ROLE, ...volumePriceRoles, DESK_ANALYST_ROLE,
  ...researchRoles, TRADER_ROLE, ...riskRoles, REVIEWER_ROLE,
]

export const defaultAnalystIds = tradingRoles.filter(role => role.team === 'analyst').map(role => role.id)
/** The single analyst seat of a study organised by horizon. */
export const deskAnalystId = DESK_ANALYST_ROLE.id
