/**
 * How far ahead a study looks. They are different questions answered from
 * different evidence: the session under way from a snapshot frozen when the
 * study was asked for; the short term from price, volume, money flow, who
 * traded the stock, the estimated chips, news, the market, the boards the stock moves with and who holds it; the medium and long term from reported
 * results, valuation, the industry, who holds the stock and announcements that change the company.
 * A point that holds for one says nothing about the other, so a study keeps
 * them apart: every claim names the horizon it speaks to, and the points for
 * and against are weighed within a horizon, never across them.
 */
export type Horizon = 'intraday' | 'short' | 'long'
export const horizonIds: readonly Horizon[] = ['intraday', 'short', 'long']
/** What an owner may choose for the next study. The session under way is not a choice: a study has it when it froze a snapshot of one. */
export const ownerHorizonIds: readonly Horizon[] = ['short', 'long']

/** One horizon or more, each once. */
export function validHorizons(value: unknown): value is Horizon[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= horizonIds.length
    && new Set(value).size === value.length && value.every(item => horizonIds.includes(item))
}

/** The chosen horizons in their fixed order, the nearest first. */
export const inHorizonOrder = (chosen: readonly Horizon[]): Horizon[] => horizonIds.filter(id => chosen.includes(id))
