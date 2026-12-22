/**
 * How far ahead a study looks. The two are different questions answered from
 * different evidence: the short term from price, volume, money flow, news and
 * the boards the stock moves with; the medium and long term from reported
 * results, valuation, the industry and announcements that change the company.
 * A point that holds for one says nothing about the other, so a study keeps
 * them apart: every claim names the horizon it speaks to, and the points for
 * and against are weighed within a horizon, never across them.
 */
export type Horizon = 'short' | 'long'
export const horizonIds: readonly Horizon[] = ['short', 'long']

/** One or both horizons, each once. */
export function validHorizons(value: unknown): value is Horizon[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= horizonIds.length
    && new Set(value).size === value.length && value.every(item => horizonIds.includes(item))
}

/** The chosen horizons in their fixed order, short first. */
export const inHorizonOrder = (chosen: readonly Horizon[]): Horizon[] => horizonIds.filter(id => chosen.includes(id))
