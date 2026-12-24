import type { RoleSpec } from './contract.mts'

const reads = ['company_of_interest','trade_date','user_intent','evidence_version'] as const
const common = ['Same pinned evidence version; cite evidence IDs and expose missing sources.',
  'Synthetic only; a dataset label is not a verified time boundary.'] as const

/**
 * The one analyst of a study organised by horizon. It reads all the evidence
 * and sets out what it establishes, horizon by horizon; it takes no side. The
 * seats above split the same reading by desk, as a team of people would, and
 * stay for the full flow and for studies made before this one.
 */
export const DESK_ANALYST_ROLE = {
  id: 'desk_analyst', team: 'desk', phase: 'analysis', reads,
  writes: ['desk_report','analyst_traces'],
  dataTools: ['get_stock_data','get_indicators','get_news','get_fundamentals','get_board_fund_flow'],
  inputConstraints: [...common,'Reads every evidence item; sorts facts by the horizon they bear on and argues for neither side.'],
  sourceRefs: [],
} as const satisfies RoleSpec

export const analystRoles = [
  {
    id: 'market_analyst', team: 'analyst', phase: 'analysis', reads,
    writes: ['market_report','analyst_traces'],
    dataTools: ['get_stock_data','get_indicators'],
    inputConstraints: [...common,'Fixed short; distinguish source window from the requested window.'],
    sourceRefs: ['tradingagents/agents/analysts/market_analyst.py:12-87,92-121'],
  },
  {
    id: 'social_media_analyst', team: 'analyst', phase: 'analysis', reads,
    writes: ['sentiment_report','analyst_traces'],
    dataTools: ['get_news','get_zt_pool','get_hot_stocks_xq'],
    inputConstraints: [...common,'Fixed short; these are sentiment proxies, not a social-post corpus. Latest hot stocks are not historical evidence.'],
    sourceRefs: ['tradingagents/agents/analysts/social_media_analyst.py:17-85'],
  },
  {
    id: 'news_analyst', team: 'analyst', phase: 'analysis', reads,
    writes: ['news_report','analyst_traces'],
    dataTools: ['get_news','get_global_news'],
    inputConstraints: [...common,'Fixed short; separate ticker and broad news; no insider tool in the role’s actual input.'],
    sourceRefs: ['tradingagents/agents/analysts/news_analyst.py:17-86'],
  },
  {
    id: 'fundamentals_analyst', team: 'analyst', phase: 'analysis', reads,
    writes: ['fundamentals_report','analyst_traces'],
    dataTools: ['get_fundamentals','get_balance_sheet','get_cashflow','get_income_statement'],
    inputConstraints: [...common,'Fixed medium, three statement views quarterly; do not infer publication time from period.'],
    sourceRefs: ['tradingagents/agents/analysts/fundamentals_analyst.py:17-79'],
  },
  {
    id: 'macro_analyst', team: 'analyst', phase: 'analysis', reads,
    writes: ['macro_report','analyst_traces'],
    dataTools: ['get_board_fund_flow','get_news'],
    inputConstraints: [...common,'Fixed medium. Board flows are a contemporary sector proxy; a latest ranking is not historical macro data.'],
    sourceRefs: ['tradingagents/agents/analysts/macro_analyst.py:10-84','tradingagents/dataflows/providers/cn_akshare_provider.py:892-914'],
  },
] as const satisfies readonly RoleSpec[]
