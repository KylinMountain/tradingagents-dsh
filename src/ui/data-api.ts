import {parseChart} from './client-api.ts'
import type {TerminalChart} from './TradingTerminal'
export type SavedChart=TerminalChart&{lastBarDate:string;snapshotVersion?:string}
export const MAX_PACKET_BYTES=48_000
export type Snapshot={symbol:string;asOf:string;version:string;importedAt:string;source:'operator'|'import'|'baostock';coverage:Record<string,'available'|'missing'>;hasChart:boolean}
export type DataView={configured:boolean;sourceConfigured:boolean;bars:{configured:boolean;source:string|null};latest:Snapshot|null;snapshots:readonly Snapshot[];lastAttempt:null|{at:string;status:string;code?:string;activeSnapshot?:Pick<Snapshot,'symbol'|'asOf'|'version'>}}
export type DataAction={action:'sync'}|{action:'import';packet:unknown}
const messages:Record<string,string>={EVIDENCE_UNAVAILABLE:'缺少匹配同一标的和截至日期的授权证据。',MARKET_INVALID_INPUT:'请检查股票代码和截至日期。',DATA_NOT_CONFIGURED:'请先在 DSH 设置数据保存位置。',SOURCE_NOT_CONFIGURED:'请先在 DSH 设置本地投研资料文件。',INVALID_PACKET:'快照未通过校验，请检查授权 JSON 格式。',SOURCE_UNAVAILABLE:'配置的本地源无法读取。',INVALID_INPUT:'提交内容无效。',DATA_CAPACITY:'快照库已满（128 份），本次未写入；已有快照保留。',FORBIDDEN:'当前会话无权访问数据管理。',DATA_UNAVAILABLE:'暂时无法读取 DSH 的数据目录。',OWNER_REQUIRED:'当前会话无权访问数据管理。',UNAUTHORIZED:'当前会话无权访问数据管理。'}
export class DataRefusal extends Error {readonly code:string
  constructor(code:string){super(Object.hasOwn(messages,code)?messages[code]:'DSH 未确认这次操作。');this.code=code}
  get denied(){return ['UNAUTHORIZED','OWNER_REQUIRED','FORBIDDEN'].includes(this.code)}
}
const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const str=(v:unknown):v is string=>typeof v==='string'
const statuses=['saved','unchanged','historical_duplicate','failed']
export function parseDataView(raw:unknown):DataView {
  const v=obj(raw)
  if(!v||v.ok!==true||typeof v.configured!=='boolean'||typeof v.sourceConfigured!=='boolean')throw new Error('DSH 返回了无法核实的数据状态。')
  const barState=obj(v.bars)
  const bars={configured:barState?.configured===true,
    source:str(barState?.source)&&/^[A-Za-z0-9 ._-]{1,40}$/.test(barState.source)?barState.source:null}
  function snapshot(rawSnapshot:unknown):Snapshot|null {
    const s=obj(rawSnapshot), coverage=obj(s?.coverage)
    if(!s||!str(s.symbol)||!str(s.asOf)||!str(s.version)||!str(s.importedAt)||!Number.isFinite(Date.parse(s.importedAt))||(s.source!=='operator'&&s.source!=='import'&&s.source!=='baostock')||typeof s.hasChart!=='boolean'||!coverage)return null
    return {symbol:s.symbol,asOf:s.asOf,version:s.version,importedAt:s.importedAt,source:s.source,coverage:Object.fromEntries(Object.entries(coverage).filter((row):row is [string,'available'|'missing']=>row[1]==='available'||row[1]==='missing')),hasChart:s.hasChart}
  }
  const latest=snapshot(v.latest)
  if(v.latest!==null&&!latest)throw new Error('DSH 返回了无法核实的快照。')
  const a=obj(v.lastAttempt)
  const rawHistory=Array.isArray(v.snapshots)?v.snapshots:[]
  const snapshots=rawHistory.flatMap(item=>snapshot(item)??[])
  const digest=(value:unknown):value is string=>str(value)&&/^[a-f0-9]{64}$/.test(value)
  let activeSnapshot:Pick<Snapshot,'symbol'|'asOf'|'version'>|undefined
  if(a?.status==='historical_duplicate'&&digest(a.matchedSha256)&&digest(a.activeSha256)&&a.matchedSha256!==a.activeSha256){
    const matched=snapshot(rawHistory.find(item=>obj(item)?.sha256===a.matchedSha256))
    const active=snapshot(rawHistory.find(item=>obj(item)?.sha256===a.activeSha256))
    if(matched&&active&&matched.symbol===active.symbol&&matched.asOf===active.asOf){
      const {symbol,asOf,version}=active
      activeSnapshot={symbol,asOf,version}
    }
  }
  const lastAttempt=a&&str(a.at)&&Number.isFinite(Date.parse(a.at))&&str(a.status)&&statuses.includes(a.status)?{at:a.at,status:a.status,code:str(a.code)?a.code:undefined,activeSnapshot}:null
  return {configured:v.configured,sourceConfigured:v.sourceConfigured,bars,latest,snapshots,lastAttempt}
}
export function createDataClient(request:typeof fetch=(url,options)=>fetch(url,options)){
  async function call(action?:DataAction,signal?:AbortSignal) {
    const deadline=AbortSignal.timeout(12_000)
    const response=await request('/api/tradingagents/data',{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline,...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{})})
    if(response.status===401||response.status===403)throw new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok===false)throw new DataRefusal(str(raw.code)?raw.code:'')
    if(!response.ok)throw new Error('DSH 未确认这次操作。')
    return parseDataView(raw)
  }
  async function chart(symbol:string,asOf:string,signal?:AbortSignal):Promise<SavedChart|null>{
    // Missing closed days may be fetched from the provider before the reply.
    const deadline=AbortSignal.timeout(65_000)
    const response=await request('/api/tradingagents/data?'+new URLSearchParams({symbol,asOf}),{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline})
    if(response.status===401||response.status===403)throw new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok===false)throw new DataRefusal(str(raw.code)?raw.code:'')
    if(!response.ok||raw?.ok!==true)throw Error('暂时无法读取日线。')
    if(raw.chart===null)return null
    const value=obj(raw.chart), chart=parseChart(value,symbol,asOf)
    const lastBarDate=chart?.bars.at(-1)?.date
    if(!chart||!lastBarDate)throw Error('DSH 返回了无法核实的日线。')
    return {...chart,lastBarDate,snapshotVersion:str(value?.snapshotVersion)?value.snapshotVersion:undefined}
  }
  return {chart,read:(signal?:AbortSignal)=>call(undefined,signal),act:(input:DataAction,signal?:AbortSignal)=>call(input,signal)}
}

const coreCoverage = new Map([
  ['market',['market','market_analyst','daily']],
  ['fundamentals',['fundamentals','fundamentals_analyst','financials']],
  ['news',['news','news_analyst']],
  ['smart_money',['smart_money','smart_money_analyst','fund_flow','capital_flow']],
])
type CoverageState='available'|'missing'|'undeclared'
export function coverageRows(latest:Snapshot|null|undefined):readonly [string,CoverageState][] {
  const declared=new Map(Object.entries(latest?.coverage??{}))
  const rows:[string,CoverageState][]=[]
  for(const [key,aliases] of coreCoverage){
    const values=aliases.flatMap(alias=>{const value=declared.get(alias);declared.delete(alias);return value?[value]:[]})
    const value=values[0]??(key==='market'&&latest?.hasChart?'available':'undeclared')
    rows.push([key,value])
  }
  return [...rows,...declared]
}

