/**
 * Checks the figures a seat wrote against the evidence it cites. Pure and
 * model-free: a figure is "verified" when the cited evidence states the same
 * number, allowing for rounding and for 万 / 亿 scaling. A figure the seat
 * derived itself is not in the evidence, so it is reported too, unless the text
 * writes out the sum or difference it came from right beside it ("91.18%减89.58%"),
 * both terms are in the evidence and the result is right: that one is counted as worked. A figure stated to a decimal place that the cited evidence
 * lacks but another item of the run states is reported with that item: the
 * seat left a reference out, which is not the same as a figure nobody can
 * trace. The result is a flag for the reader and for later seats; it never
 * refuses a product.
 *
 * Not checked: bare counts ("近 5 日", "3 个季度"), dates, stock codes, and
 * the direction of a change stated in words ("下降 5%" against "+5.00%").
 */
export type Claim = Readonly<{ text: string; evidenceIds: readonly string[]; horizon?: 'intraday' | 'short' | 'long' }>
/** `elsewhere`: up to three evidence items of the run that state the figure and that the part does not cite. */
export type AuditFinding = Readonly<{ part: 'text' | 'claim' | 'basis' | 'risk'; index?: number; figure: string; elsewhere?: readonly string[] }>
/** `worked`: how many figures are the result of a sum or difference written out in the same text. */
export type ProductAudit = Readonly<{ figures: number; worked?: number; unverified: readonly AuditFinding[] }>
/** `at` and `end` are where the figure stands in the text it was read from. */
type Figure = Readonly<{ written: string; value: number; place: number; scalable: boolean; at: number; end: number }>

const dates = /\d{4}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{1,2}|\d{4}\s*年(?:\s*\d{1,2}\s*月)?(?:\s*\d{1,2}\s*日)?|\d{1,2}\s*月\s*\d{1,2}\s*日|\d{6}\s*\.\s*(?:SH|SZ|BJ)|(?<!\d)\d{8}(?!\d)/gi
// The digits in an index's name (沪深300, 中证A500, 科创50) are part of the name, not a figure it states.
const indexNames = /(?:沪深|中证|上证|深证|科创|创业板|北证|国证)\s*A?\d{2,4}(?![\d.,]*\d)/g
const number = /(?<![\d.])[+\-−–]?\s*(\d[\d,]*(?:\.\d+)?)\s*(%|％|‰|个百分点|百分点|万亿|亿|万|元|倍)?/g
const scales = [1, 1e4, 1e-4, 1e8, 1e-8]

/** What is taken out leaves its room behind, so that a figure's place in the text stays its own. */
const blank = (taken: string) => ' '.repeat(taken.length)
/** The numbers in a text worth checking: those with a decimal point, a percent sign or a money or multiple unit. */
export function figuresIn(text: string, evidenceIds: readonly string[] = []): Figure[] {
  let plain = String(text)
  // An evidence id quoted inline ("fin-2025-09-30") is a reference, not a figure.
  for (const id of [...evidenceIds].sort((a, b) => b.length - a.length)) if (id) plain = plain.split(id).join(blank(id))
  plain = plain.replace(dates, blank).replace(indexNames, blank)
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
    const at = match.index + match[0].length - match[0].trimStart().length
    found.push({
      at, end: at + match[0].trim().length,
      written: match[0].trim().replace(/\s+/g, ' '), value,
      place: decimals ? 10 ** -decimals : 10 ** zeros,
      scalable: !unit || ['万亿', '亿', '万', '元'].includes(unit),
    })
  }
  return found
}

// A date in the evidence is not a figure it states: the day of the month would pass for any small whole number.
// Only a date written out in full is taken for one, so a price before a fall ("1448.5 -0.40%") is left alone.
// Nor is the number in a news item's link, which ends where the Chinese text goes on: nothing need separate them.
const withoutDates = (text: string) => String(text).replace(/https?:\/\/[!-~]+/g, ' ').replace(/(?<![\d.])(?:19|20)\d{2}-\d{2}-\d{2}(?![\d.])/g, ' ').replace(indexNames, ' ')
function numbersIn(text: string): number[] {
  const values: number[] = []
  for (const match of withoutDates(text).matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const value = Number(match[0].replaceAll(',', ''))
    if (Number.isFinite(value)) values.push(value)
  }
  return values
}

const states = (stated: readonly number[], figure: Figure) => stated.some(value =>
  (figure.scalable ? scales : [1]).some(scale => Math.abs(value * scale - figure.value) <= figure.place / 2 + 1e-9))

/** The numbers of a text with their units counted, by size: 320.00 万 is 3,200,000. A percentage is kept apart. */
const amountsIn = (text: string) => [...withoutDates(text).matchAll(number)].map(match => {
  const { value, percent } = measured(match[0].trim())
  return { value: Math.abs(value), percent }
})

const amount = String.raw`[+\-−–]?\s*\d[\d,]*(?:\.\d+)?\s*(?:%|％|个百分点|百分点|万亿|亿|万|元|倍)?元?`
// In words the operator is plain. A sign alone also separates two figures ("1448.5 -0.40%"), so it needs its "=".
const workings = [
  new RegExp(`(${amount})\\s*(减去|减|加上|加)\\s*(${amount})`, 'g'),
  new RegExp(`(${amount})\\s*([-−–+＋])\\s*(${amount})(?=\\s*[=＝])`, 'g'),
]
const percents = ['%', '％', '个百分点', '百分点']
/** A figure as the number it stands for, sign and unit counted; percentages apart from everything else. */
function measured(written: string) {
  const unit = /(%|％|个百分点|百分点|万亿|亿|万)/.exec(written)?.[1]
  const value = Number(/\d[\d,]*(?:\.\d+)?/.exec(written)![0].replaceAll(',', '')) * (/^[-−–]/.test(written) ? -1 : 1)
  const scale = unit === '万亿' ? 1e12 : unit === '亿' ? 1e8 : unit === '万' ? 1e4 : 1
  return { value: value * scale, scale, percent: percents.includes(unit ?? '') }
}
/** What the sums and differences written out in a text come to, where the evidence states both terms. */
function workedIn(text: string, stated: readonly number[]) {
  return workings.flatMap(form => [...text.matchAll(form)].flatMap(match => {
    const [whole, left, operator, right] = match
    const terms = [left!, right!].map(term => ({ ...measured(term.trim()), figure: figuresIn(term)[0] }))
    const [a, b] = terms as [typeof terms[0], typeof terms[0]]
    if (a.percent !== b.percent || !terms.every(term => term.figure && states(stated, term.figure))) return []
    return [{ value: /[减\-−–]/.test(operator!) ? a.value - b.value : a.value + b.value, percent: a.percent, at: match.index, end: match.index + whole.length }]
  }))
}
const equals = /^元?\s*计?[，,]?\s*(?:[=＝≈]|等于|得到|得|约为|为|即|是)\s*约?\s*$/
const fall = /[降减少低落缩窄跌亏]|流出/, change = new RegExp('[差增升高多涨扩]|' + fall.source), other = /另|此外|其中|还有|以及|同时/
const working = /^元?\s*(?:[（(]|[，,]\s*(?:按|即|由|用))[^\d。；;！？\n]{0,12}$/
/**
 * Whether a figure is what a working beside it comes to: next after it ("A减B=C", "A减B，提升C") or
 * right before it ("相差C（按A减B计）"), with nothing else stated in between. "相差" gives a size, whichever
 * way round the difference was taken, and so does a fall written without its sign; any other wording has to have the sign too.
 */
function comesTo(figure: Figure, result: ReturnType<typeof workedIn>[number], text: string) {
  const after = figure.at >= result.end
  const between = after ? text.slice(result.end, figure.at) : text.slice(figure.end, result.at)
  if (after ? !equals.test(between) && !(between.length <= 16 && !/[\d。；;！？\n]/.test(between) && change.test(between) && !other.test(between))
    : figure.end > result.at || !working.test(between)) return false
  const own = measured(figure.written)
  if (own.percent !== result.percent) return false
  const said = after ? between : /[^，,。；;：:！？\n（(]{0,12}$/.exec(text.slice(0, figure.at))![0]
  const size = /差/.test(said) || !/^[+\-−–]/.test(figure.written) && fall.test(said)
  const [stood, came] = size ? [Math.abs(own.value), Math.abs(result.value)] : [own.value, result.value]
  return Math.abs(came - stood) <= figure.place * own.scale / 2 + 1e-9 * own.scale
}

function missing(text: string, sources: readonly string[], evidenceIds: readonly string[]) {
  const figures = figuresIn(text, evidenceIds)
  const stated = sources.flatMap(numbersIn)
  const absent = figures.filter(figure => !states(stated, figure))
  const results = absent.length ? workedIn(text, stated) : []
  const missed = absent.filter(figure => !results.some(result => comesTo(figure, result, text)))
  return { figures: figures.length, worked: absent.length - missed.length, missed }
}

/** Figures in `text` that none of the `sources` state. */
export function checkFigures(text: string, sources: readonly string[], evidenceIds: readonly string[] = []) {
  const { figures, missed } = missing(text, sources, evidenceIds)
  return { figures, unverified: [...new Set(missed.map(figure => figure.written))] }
}

type Evidence = readonly Readonly<{ id: string; summary: string }>[]

/**
 * Where each figure of a text is stated: its place in the text, and the evidence items with the same number, up to three.
 * Only figures written to a decimal place; a whole number turns up in too many items by chance.
 * Equal numbers are all this knows: it does not say what the writer read. With `units` the unit has to agree too, for a
 * text that says which items it rests on: 320.00 万 is then no price of 320.00, and 2.66 亿元 no 2.66%.
 */
export function whereStated(text: string, evidence: Evidence, units = false): readonly Readonly<{ at: number; end: number; evidenceIds: readonly string[] }>[] {
  if (units) {
    const stated = evidence.map(item => ({ id: item.id, amounts: amountsIn(item.summary) }))
    return figuresIn(text, evidence.map(item => item.id)).filter(figure => figure.place < 1).map(figure => {
      const own = measured(figure.written), near = figure.place * own.scale / 2 + 1e-9 * own.scale
      return { at: figure.at, end: figure.end, evidenceIds: stated.filter(item =>
        item.amounts.some(amount => amount.percent === own.percent && Math.abs(amount.value - Math.abs(own.value)) <= near)).slice(0, 3).map(item => item.id) }
    })
  }
  // A date's digits would pass for a scaled figure (2026 as 0.20 万).
  const stated = evidence.map(item => ({ id: item.id, numbers: numbersIn(item.summary.replace(dates, ' ')) }))
  return figuresIn(text, evidence.map(item => item.id)).filter(figure => figure.place < 1).map(figure => ({
    at: figure.at, end: figure.end, evidenceIds: stated.filter(item => states(item.numbers, figure)).slice(0, 3).map(item => item.id),
  }))
}
const texts = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

/** One accepted product against the pinned evidence of its run. */
export function auditProduct(product: unknown, evidence: Evidence): ProductAudit {
  const byId = new Map(evidence.map(item => [item.id, item.summary]))
  const allIds = [...byId.keys()]
  const stated = evidence.map(item => ({ id: item.id, numbers: numbersIn(item.summary) }))
  let figures = 0, worked = 0
  const unverified: AuditFinding[] = []
  const check = (part: AuditFinding['part'], text: unknown, ids: unknown, index?: number) => {
    if (typeof text !== 'string') return
    const own = new Set(texts(ids))
    const result = missing(text, [...own].flatMap(id => byId.has(id) ? [byId.get(id)!] : []), allIds)
    figures += result.figures
    worked += result.worked
    const seen = new Set<string>()
    for (const figure of result.missed) {
      if (seen.has(figure.written)) continue
      seen.add(figure.written)
      // A whole number turns up in too many items by chance to say where it came from.
      const elsewhere = figure.place < 1 ? stated.filter(item => !own.has(item.id) && states(item.numbers, figure)).slice(0, 3).map(item => item.id) : []
      unverified.push({ part, ...(index === undefined ? {} : { index }), figure: figure.written, ...(elsewhere.length ? { elsewhere } : {}) })
    }
  }
  const record = product as Record<string, unknown> | null
  if (record?.kind === 'proposal') {
    const proposal = record.proposal as Record<string, unknown> | undefined
    const ids = proposal?.evidenceIds
    check('text', proposal?.summary, ids)
    texts(proposal?.basis).forEach((text, index) => check('basis', text, ids, index))
    texts(proposal?.risks).forEach((text, index) => check('risk', text, ids, index))
  } else if (record) {
    // The narrative may rest on anything the product cites; a claim only on its own references.
    check('text', record.text, record.evidenceIds)
    if (Array.isArray(record.claims)) record.claims.forEach((claim, index) => check('claim', claim?.text, claim?.evidenceIds, index))
  }
  return Object.freeze({ figures, ...(worked ? { worked } : {}), unverified: Object.freeze(unverified) })
}
