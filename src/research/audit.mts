/**
 * Checks the figures a seat wrote against the evidence it cites. Pure and
 * model-free: a figure is "verified" when the cited evidence states the same
 * number, allowing for rounding and for 万 / 亿 scaling. A figure the seat
 * derived itself (a difference, a ratio) is not in the evidence, so it is
 * reported too. The result is a flag for the reader and for later seats; it
 * never refuses a product.
 *
 * Not checked: bare counts ("近 5 日", "3 个季度"), dates, stock codes, and
 * the direction of a change stated in words ("下降 5%" against "+5.00%").
 */
export type Claim = Readonly<{ text: string; evidenceIds: readonly string[] }>
export type AuditFinding = Readonly<{ part: 'text' | 'claim' | 'basis' | 'risk'; index?: number; figure: string }>
export type ProductAudit = Readonly<{ figures: number; unverified: readonly AuditFinding[] }>
type Figure = Readonly<{ written: string; value: number; place: number; scalable: boolean }>

const dates = /\d{4}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{1,2}|\d{4}\s*年(?:\s*\d{1,2}\s*月)?(?:\s*\d{1,2}\s*日)?|\d{1,2}\s*月\s*\d{1,2}\s*日|\d{6}\s*\.\s*(?:SH|SZ|BJ)|(?<!\d)\d{8}(?!\d)/gi
const number = /(?<![\d.])[+\-−–]?\s*(\d[\d,]*(?:\.\d+)?)\s*(%|％|‰|个百分点|百分点|万亿|亿|万|元|倍)?/g
const scales = [1, 1e4, 1e-4, 1e8, 1e-8]

/** The numbers in a text worth checking: those with a decimal point, a percent sign or a money or multiple unit. */
export function figuresIn(text: string, evidenceIds: readonly string[] = []): Figure[] {
  let plain = String(text)
  // An evidence id quoted inline ("fin-2025-09-30") is a reference, not a figure.
  for (const id of [...evidenceIds].sort((a, b) => b.length - a.length)) if (id) plain = plain.split(id).join(' ')
  plain = plain.replace(dates, ' ')
  const found: Figure[] = []
  for (const match of plain.matchAll(number)) {
    const digits = match[1]!.replaceAll(',', '')
    const unit = match[2]
    const decimals = digits.includes('.') ? digits.length - digits.indexOf('.') - 1 : 0
    if (!decimals && !unit) continue
    const value = Number(digits)
    if (!Number.isFinite(value)) continue
    // "约 1500 亿" is written to the hundred: the precision of a round number is its trailing zeros.
    const zeros = decimals || value === 0 ? 0 : /0*$/.exec(digits)![0].length
    found.push({
      written: match[0].trim().replace(/\s+/g, ' '), value,
      place: decimals ? 10 ** -decimals : 10 ** zeros,
      scalable: !unit || ['万亿', '亿', '万', '元'].includes(unit),
    })
  }
  return found
}

function numbersIn(text: string): number[] {
  const values: number[] = []
  for (const match of String(text).matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const value = Number(match[0].replaceAll(',', ''))
    if (Number.isFinite(value)) values.push(value)
  }
  return values
}

/** Figures in `text` that none of the `sources` state. */
export function checkFigures(text: string, sources: readonly string[], evidenceIds: readonly string[] = []) {
  const figures = figuresIn(text, evidenceIds)
  const stated = sources.flatMap(numbersIn)
  const unverified = figures.filter(figure => !stated.some(value =>
    (figure.scalable ? scales : [1]).some(scale =>
      Math.abs(value * scale - figure.value) <= figure.place / 2 + 1e-9))).map(figure => figure.written)
  return { figures: figures.length, unverified: [...new Set(unverified)] }
}

type Evidence = readonly Readonly<{ id: string; summary: string }>[]
const texts = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

/** One accepted product against the pinned evidence of its run. */
export function auditProduct(product: unknown, evidence: Evidence): ProductAudit {
  const byId = new Map(evidence.map(item => [item.id, item.summary]))
  const allIds = [...byId.keys()]
  const cited = (ids: unknown) => texts(ids).flatMap(id => byId.has(id) ? [byId.get(id)!] : [])
  let figures = 0
  const unverified: AuditFinding[] = []
  const check = (part: AuditFinding['part'], text: unknown, sources: readonly string[], index?: number) => {
    if (typeof text !== 'string') return
    const result = checkFigures(text, sources, allIds)
    figures += result.figures
    for (const figure of result.unverified) unverified.push({ part, ...(index === undefined ? {} : { index }), figure })
  }
  const record = product as Record<string, unknown> | null
  if (record?.kind === 'proposal') {
    const proposal = record.proposal as Record<string, unknown> | undefined
    const sources = cited(proposal?.evidenceIds)
    check('text', proposal?.summary, sources)
    texts(proposal?.basis).forEach((text, index) => check('basis', text, sources, index))
    texts(proposal?.risks).forEach((text, index) => check('risk', text, sources, index))
  } else if (record) {
    // The narrative may rest on anything the product cites; a claim only on its own references.
    check('text', record.text, cited(record.evidenceIds))
    if (Array.isArray(record.claims)) record.claims.forEach((claim, index) => check('claim', claim?.text, cited(claim?.evidenceIds), index))
  }
  return Object.freeze({ figures, unverified: Object.freeze(unverified) })
}
