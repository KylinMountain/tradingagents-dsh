import { aboutHere } from './usage-ping.mjs'

// A newer version: a plugin is updated by removing it and adding it again, so
// an installed copy stays as it is unless its owner hears of a newer one. About
// once an hour the plugin asks an npm registry which version of the package is
// the latest, and the panel says so when that one is newer than the one running
// and old enough to be installed. The mirror in mainland China is asked first:
// the desktop app's 添加插件 installs from it there, so what it names is what
// an owner gets. The official registry is asked only when the mirror cannot be
// read, and the newer of the two answers is never taken. The request names the
// package and nothing of the installation: no device id, no key. Nothing is
// asked of the data service. `updateCheck: false` in the row turns it off.

export const packageName='tradingagents-dsh'
export const registries=['https://registry.npmmirror.com','https://registry.npmjs.org']
/** DSH's installer passes over a version published within the last day and installs the one before it, so a version that young is not yet an update. */
export const installableAfterMs=24*3_600_000
// A publish time may run a little ahead of this computer's clock, no more.
const clockSkewMs=5*60_000
// The whole document of a package this size is tens of kilobytes; one far larger is not it.
const maxDocument=4_000_000

const number='(?:0|[1-9]\\d{0,8})', word=`(?:${number}|\\d*[A-Za-z-][0-9A-Za-z-]*)`
const plain=new RegExp(`^(${number})\\.(${number})\\.(${number})(?:-(${word}(?:\\.${word})*))?$`)

/** The parts of a plain version (1.2.3 or 1.2.3-rc.1), or undefined. A registry's answer comes from the network and is shown in the panel, so nothing else is read as a version. */
export function parseVersion(text){
  const found=typeof text==='string'&&text.length<=64?plain.exec(text):null
  return found?{core:[+found[1],+found[2],+found[3]],pre:found[4]?.split('.')??[]}:undefined
}

/** Semver's order: -1, 0 or 1, and undefined when either is not a plain version. A version with a suffix comes before the same version without one. */
export function compareVersions(a,b){
  const x=parseVersion(a), y=parseVersion(b)
  if(!x||!y)return undefined
  for(let i=0;i<3;i++)if(x.core[i]!==y.core[i])return x.core[i]<y.core[i]?-1:1
  if(!x.pre.length||!y.pre.length)return x.pre.length===y.pre.length?0:x.pre.length?-1:1
  for(let i=0;i<Math.min(x.pre.length,y.pre.length);i++){
    const p=x.pre[i], q=y.pre[i]
    if(p===q)continue
    // Numbers are compared as numbers and come before words; words are compared letter by letter.
    const pn=/^\d+$/.test(p), qn=/^\d+$/.test(q)
    if(pn&&qn)return +p<+q?-1:1
    if(pn!==qn)return pn?-1:1
    return p<q?-1:1
  }
  return x.pre.length===y.pre.length?0:x.pre.length<y.pre.length?-1:1
}

export const updateAllowed=config=>config?.updateCheck!==false
/** The version running, as the usage ping reads it; undefined when it cannot be read. */
export const runningVersion=()=>{try{return aboutHere().version}catch{return undefined}}

async function textWithin(response,limit){
  const parts=[]
  let size=0
  for await(const part of response.body){
    if((size+=part.length)>limit)throw Error('Document too large')
    parts.push(part)
  }
  return Buffer.concat(parts).toString('utf8')
}

/** What one registry names as the latest version, and when each of the package's versions was published (NaN when it does not say). Throws when the registry cannot be read. */
async function latestAt(registry,{fetch,timeoutMs}){
  // The package's whole document: `/latest` names the version but not when it was published.
  // The agent is named here so that the program making the request adds nothing of the app or the system.
  const response=await fetch(registry+'/'+packageName,{redirect:'error',headers:{accept:'application/json','user-agent':'node'},
    signal:AbortSignal.timeout(timeoutMs)})
  if(!response.ok){
    // An answer left unread keeps its connection open.
    await response.body?.cancel().catch(()=>{})
    throw Error('Registry answered '+response.status)
  }
  const doc=JSON.parse(await textWithin(response,maxDocument))
  const version=doc?.['dist-tags']?.latest
  if(!parseVersion(version))throw Error('No latest version')
  const times=doc.time!==null&&typeof doc.time==='object'?doc.time:{}
  const at=name=>Object.hasOwn(times,name)&&typeof times[name]==='string'?Date.parse(times[name]):NaN
  // The releases before it, for when the latest is too young to install: no test builds, and nothing withdrawn.
  const listed=doc.versions!==null&&typeof doc.versions==='object'?doc.versions:undefined
  const earlier=Object.keys(times).filter(name=>name!==version&&parseVersion(name)?.pre.length===0&&compareVersions(name,version)===-1&&
    (!listed||Object.hasOwn(listed,name)))
  return {version,releases:[version,...earlier].map(name=>({version:name,publishedAt:at(name)}))}
}

/**
 * `status()` is what was last learned, read without waiting; `check()` asks
 * again when that is older than `cacheMs`, counted from when it asked. A newer
 * version is named only once it is `minAgeMs` old: until then the installer
 * would still give the one before it, so the newest release that is old enough
 * is the one named. One whose publish time is missing or unreadable is not
 * named at all.
 */
export function createUpdateCheck({current=runningVersion(),enabled=true,fetch=globalThis.fetch,clock=Date.now,sources=registries,
  cacheMs=3_600_000,retryMs=3_600_000,timeoutMs=8_000,minAgeMs=installableAfterMs}={}){
  const running=parseVersion(current)?current:undefined, on=enabled!==false&&!!running&&typeof fetch==='function'
  // The newer versions with a publish time, the newest first.
  let found=[], nextCheck=0, pending
  const latest=()=>found.find(release=>clock()-release.publishedAt>=minAgeMs)?.version
  const status=()=>running?{current:running,...(on?{}:{off:true}),...(latest()?{latest:latest()}:{})}:undefined
  async function ask(){
    // Counted from the asking, so that a slow answer does not push the next one past its hour.
    const asked=clock()
    for(const registry of sources){
      let answer
      try{answer=await latestAt(registry,{fetch,timeoutMs})}catch{continue}
      // A young version is kept with its time, so it is named when it has aged, without asking again.
      found=answer.releases.filter(release=>compareVersions(release.version,running)===1&&
        Number.isFinite(release.publishedAt)&&release.publishedAt<=clock()+clockSkewMs)
        .sort((a,b)=>compareVersions(b.version,a.version))
      nextCheck=asked+cacheMs
      return
    }
    // No registry could be read: what was known stands.
    nextCheck=asked+retryMs
  }
  return {
    enabled:on,
    /** For the panel: the version running, `off` when nothing is asked, and a newer version when there is one to install. Nothing when the running version is unknown. */
    status,
    /** Asks a registry when the last answer is old, and resolves to the status. Never rejects. */
    check(){
      if(!on||clock()<nextCheck)return Promise.resolve(status())
      return pending??=ask().catch(()=>{nextCheck=clock()+retryMs}).then(status).finally(()=>{pending=undefined})
    },
  }
}

/** Looks soon after the start and again every hour, as the usage ping does: a host may run for days. */
export function watchUpdates(update,{first=30_000,every=60*60_000}={}){
  const look=()=>void update.check().catch(()=>{})
  const soon=setTimeout(look,first), hourly=setInterval(look,every)
  soon.unref();hourly.unref()
  return ()=>{clearTimeout(soon);clearInterval(hourly)}
}
