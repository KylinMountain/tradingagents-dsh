import {parseChart} from './client-api.ts'
import type {TerminalChart} from './TradingTerminal'
export type SavedChart=TerminalChart&{lastBarDate:string;snapshotVersion?:string}
export const MAX_PACKET_BYTES=48_000
export type Snapshot={symbol:string;asOf:string;version:string;importedAt:string;source:'operator'|'import'|'baostock';coverage:Record<string,'available'|'missing'>;hasChart:boolean}
export type SyncScope='symbol'|'market'
export type SyncSource='directory'|'baostock'
type ScheduleDraft={source?:SyncSource;enabled:boolean;days:'daily';timezone:'Asia/Shanghai';time:string}&({scope:'market'}|{scope:'symbol';symbol:string;lookbackDays?:number})
type Schedule=ScheduleDraft&{status:'disabled'|'ready'|'unavailable';nextRun:string|null;lastRun:null|{at:string;status:string;code?:string;scope?:SyncScope;symbol?:string}}
export type DataView={configured:boolean;sourceConfigured:boolean;baoStockConfigured:boolean;marketSourceConfigured:boolean;dataDirectory:{configured:boolean;selection:string|null;choices:string[]};marketSnapshot:null|{asOf:string;scope:'all'|'single';symbol?:string;symbols:number;importedAt:string};latest:Snapshot|null;snapshots:readonly Snapshot[];lastAttempt:null|{at:string;status:string;code?:string;activeSnapshot?:Pick<Snapshot,'symbol'|'asOf'|'version'>};schedule:Schedule|null}
export type DataAction={action:'fetch_baostock';symbol:string;start:string;asOf:string}|{action:'sync_market';asOf:string;scope:'single'|'all';symbol?:string}|{action:'set_directory';selection:string|null}|{action:'sync'}|{action:'import';packet:unknown}|({action:'schedule'}&ScheduleDraft)
const messages:Record<string,string>={BAOSTOCK_NOT_CONFIGURED:'宿主尚未配置 BaoStock。',BAOSTOCK_SDK_UNAVAILABLE:'宿主的 Python 环境需要 BaoStock 0.9.4。',BAOSTOCK_UNAVAILABLE:'BaoStock 请求未成功，保留原快照。',BAOSTOCK_NO_BARS:'没有可用交易日线，保留原快照。',BAOSTOCK_BUSY:'已有数据同步正在处理，请稍后再试。',EVIDENCE_UNAVAILABLE:'缺少匹配同一标的和截至日期的授权证据。',MARKET_BUSY:'已有数据同步正在处理，请稍后再试。',MARKET_INVALID_PACKET:'授权目录文件未通过格式或行情校验，原快照不变。',MARKET_NO_SYMBOL:'授权来源文件未包含所选标的，原快照不变。',MARKET_STORE_UNAVAILABLE:'暂无法写入宿主的数据存储，请检查存储配置。',MARKET_NOT_CONFIGURED:'宿主未配置授权目录。',MARKET_INVALID_INPUT:'请检查授权目录选择、标的和截至日期。',MARKET_CANCELLED:'目录同步已取消。',MARKET_NO_DATA:'没有与选定范围及日期匹配的目录数据。',MARKET_SOURCE_NOT_CONFIGURED:'未配置全市场授权源目录。',MARKET_SOURCE_UNAVAILABLE:'无法读取匹配日期的授权目录文件，保留最近快照。',INVALID_MARKET_PACKET:'全市场文件未通过校验，保留最近快照。',DATA_DIRECTORY_NOT_CONFIGURED:'宿主尚未配置授权数据目录。',DATA_NOT_CONFIGURED:'宿主未配置数据存储。',SOURCE_NOT_CONFIGURED:'宿主未配置可同步的本地源。',INVALID_PACKET:'快照未通过校验，请检查授权 JSON 格式。',SOURCE_UNAVAILABLE:'配置的本地源无法读取。',SCHEDULE_UNAVAILABLE:'宿主没有采集服务，无法启用定时采集。',INVALID_INPUT:'提交内容无效。',DATA_CAPACITY:'快照库已满（128 份），本次未写入；已有快照保留。',FORBIDDEN:'当前会话无权访问数据管理。',DATA_UNAVAILABLE:'暂无法读取宿主数据目录。',OWNER_REQUIRED:'当前会话无权访问数据管理。',UNAUTHORIZED:'当前会话无权访问数据管理。'}
export class DataRefusal extends Error {readonly code:string
  constructor(code:string){super(Object.hasOwn(messages,code)?messages[code]:'宿主未确认这次操作。');this.code=code}
  get denied(){return ['UNAUTHORIZED','OWNER_REQUIRED','FORBIDDEN'].includes(this.code)}
}
const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const str=(v:unknown):v is string=>typeof v==='string'
const statuses=['saved','unchanged','historical_duplicate','failed','queued','running']
export function parseDataView(raw:unknown):DataView {
  const v=obj(raw), schedule=obj(v?.schedule)
  if(!v||v.ok!==true||typeof v.configured!=='boolean'||typeof v.sourceConfigured!=='boolean')throw new Error('宿主返回了无法核实的数据状态。')
  const timestamp=(value:unknown):value is string=>typeof value==='string'&&Number.isFinite(Date.parse(value))
  const nextRun=timestamp(schedule?.nextRun)?schedule.nextRun:null
  const last=obj(schedule?.lastRun)
  const lastRun:Schedule['lastRun']=last&&timestamp(last.at)&&str(last.status)?{at:last.at,status:last.status,code:str(last.code)&&/^[A-Z_]{1,64}$/.test(last.code)?last.code:undefined,scope:last.scope==='market'||last.scope==='symbol'?last.scope:undefined,symbol:last.scope==='symbol'&&str(last.symbol)&&/^\d{6}\.(SH|SZ)$/.test(last.symbol)?last.symbol:undefined}:null
  let draft:Schedule|null=null
  if(schedule&&str(schedule.time)&&/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(schedule.time)&&schedule.timezone==='Asia/Shanghai'){
    if(schedule.days==='daily'&&typeof schedule.enabled==='boolean'&&(schedule.status==='ready'||schedule.status==='disabled'||schedule.status==='unavailable')){
      const source:SyncSource|undefined=schedule.source==='directory'||schedule.source==='baostock'?schedule.source:undefined
      const shared:Pick<Schedule,'source'|'time'|'days'|'timezone'|'enabled'|'status'|'nextRun'|'lastRun'>={source,time:schedule.time,days:'daily' as const,timezone:'Asia/Shanghai' as const,enabled:schedule.enabled,status:schedule.status,nextRun,lastRun}
      if(schedule.scope==='market')draft={...shared,scope:'market'}
      if(schedule.scope==='symbol')draft={...shared,scope:'symbol',symbol:str(schedule.symbol)?schedule.symbol:'',lookbackDays:typeof schedule.lookbackDays==='number'&&Number.isInteger(schedule.lookbackDays)&&schedule.lookbackDays>=1&&schedule.lookbackDays<=121?schedule.lookbackDays:7}
    }else if(schedule.days==='trading-days'&&schedule.enabled===false)
      draft={time:schedule.time,days:'daily',timezone:'Asia/Shanghai',enabled:false,status:'disabled',scope:'symbol',symbol:'',lookbackDays:7,nextRun:null,lastRun:null}
  }
  const directory=obj(v.dataDirectory), market=obj(v.marketSnapshot), marketCoverage=obj(market?.coverage)
  const safeName=(name:unknown):name is string=>typeof name==='string'&&/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,79}$/.test(name)&&name!=='.'&&name!=='..'
  const choices=Array.isArray(directory?.choices)?directory.choices.filter(safeName):[]
  const dataDirectory={configured:directory?.configured===true,selection:safeName(directory?.selection)?directory.selection:null,choices}
  const marketSnapshot=(market?.scope==='all'||market?.scope==='single')&&str(market.asOf)&&/^\d{4}-\d{2}-\d{2}$/.test(market.asOf)&&timestamp(market.importedAt)&&marketCoverage?.status==='unverified'&&typeof marketCoverage.symbols==='number'&&Number.isSafeInteger(marketCoverage.symbols)&&marketCoverage.symbols>=0
    ?{scope:market.scope,symbol:str(market.symbol)?market.symbol:undefined,asOf:market.asOf,importedAt:market.importedAt,symbols:marketCoverage.symbols}:null
  function snapshot(rawSnapshot:unknown):Snapshot|null {
    const s=obj(rawSnapshot), coverage=obj(s?.coverage)
    if(!s||!str(s.symbol)||!str(s.asOf)||!str(s.version)||!str(s.importedAt)||!Number.isFinite(Date.parse(s.importedAt))||(s.source!=='operator'&&s.source!=='import'&&s.source!=='baostock')||typeof s.hasChart!=='boolean'||!coverage)return null
    return {symbol:s.symbol,asOf:s.asOf,version:s.version,importedAt:s.importedAt,source:s.source,coverage:Object.fromEntries(Object.entries(coverage).filter((row):row is [string,'available'|'missing']=>row[1]==='available'||row[1]==='missing')),hasChart:s.hasChart}
  }
  const latest=snapshot(v.latest)
  if(v.latest!==null&&!latest)throw new Error('宿主返回了无法核实的快照。')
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
  return {configured:v.configured,sourceConfigured:v.sourceConfigured,baoStockConfigured:v.baoStockConfigured===true,marketSourceConfigured:v.marketSourceConfigured===true,dataDirectory,marketSnapshot:marketSnapshot as DataView['marketSnapshot'],latest,snapshots,lastAttempt,schedule:draft}
}
export function createDataClient(request:typeof fetch=(url,options)=>fetch(url,options)){
  async function call(action?:DataAction,signal?:AbortSignal) {
    const deadline=AbortSignal.timeout(action?.action==='fetch_baostock'?25_000:12_000)
    const response=await request('/api/tradingagents/data',{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline,...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{})})
    if(response.status===401||response.status===403)throw new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok===false)throw new DataRefusal(str(raw.code)?raw.code:'')
    if(!response.ok)throw new Error('宿主未确认这次操作。')
    return parseDataView(raw)
  }
  async function chart(symbol:string,asOf:string,signal?:AbortSignal):Promise<SavedChart|null>{
    const deadline=AbortSignal.timeout(12_000)
    const response=await request('/api/tradingagents/data?'+new URLSearchParams({symbol,asOf}),{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline})
    if(response.status===401||response.status===403)throw new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok===false)throw new DataRefusal(str(raw.code)?raw.code:'')
    if(!response.ok||raw?.ok!==true)throw Error('暂时无法读取已同步行情。')
    if(raw.chart===null)return null
    const value=obj(raw.chart), chart=parseChart(value,symbol,asOf)
    const lastBarDate=chart?.bars.at(-1)?.date
    if(!chart||!lastBarDate)throw Error('宿主返回了无法核实的已同步行情。')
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

/** Acceptance times belong to each dataset; attempts never advance either one. */
export function dataOverview(view:DataView|null){
  const datasets=[
    ...(view?.latest?[{kind:'research' as const,asOf:view.latest.asOf,importedAt:view.latest.importedAt}]:[]),
    ...(view?.marketSnapshot?[{kind:'directory' as const,asOf:view.marketSnapshot.asOf,importedAt:view.marketSnapshot.importedAt}]:[]),
  ]
  const manual=view?.lastAttempt??null
  const timed=view?.schedule?.lastRun??null
  const attempt=timed&&(!manual||Date.parse(timed.at)>Date.parse(manual.at))
    ?{...timed,kind:'scheduled' as const}:manual?{...manual,kind:'manual' as const}:null
  return {datasets,attempt}
}
