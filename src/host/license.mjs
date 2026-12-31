// A licence turns on what the plugin leaves off: a study that states a
// direction, and whatever else the service says it carries. It is a secret the service's operator issues and one installation
// holds; the plugin reads it from the environment, presents it to the service
// (protocol 7.6), and takes the service's word for it. A granted answer is kept
// for a while, so an outage in the middle of a day does not change what a
// study concludes; a refusal takes effect at once.

const pattern=/^ta_lic_[0-9A-Za-z]{40}$/
export const licenseVariable='TRADINGAGENTS_LICENSE'
/** The licence the process was started with, if any: the environment's, else the row's. */
export const licenseSecret=(config,env=process.env)=>[env?.[licenseVariable],config?.license].map(v=>typeof v==='string'?v.trim():'').find(Boolean)??''

/**
 * `granted()` is what the service last said, read without waiting; `check()`
 * asks again when the answer is older than `recheckMs`. When the service
 * cannot be asked, a grant younger than `graceMs` stands and nothing else is
 * granted. A licence with an end stops at its end whatever was cached.
 */
export function createLicense({cloud,secret,clock=Date.now,recheckMs=10*60_000,retryMs=60_000,graceMs=6*3600_000}={}){
  const key=typeof secret==='string'?secret.trim():'', wellFormed=pattern.test(key)
  let state=!key?{state:'none'}:wellFormed?{state:'unchecked'}:{state:'refused',code:'LICENSE_INVALID'}
  let nextCheck=0, grantedAt=0, pending
  const ended=()=>state.expiresAt!==undefined&&clock()>=Date.parse(state.expiresAt)
  const alive=()=>state.state==='granted'&&!ended()
  // What a licence carries is the service's to say: the stance unless it says not, anything else only when it says so.
  const has=feature=>alive()&&(feature==='stance'?state.stance!==false:state[feature]===true)
  const granted=()=>has('stance')
  async function ask(signal){
    try{
      const answer=await cloud.license(key,signal)
      nextCheck=clock()+recheckMs
      if(answer.granted){grantedAt=clock();state={state:'granted',...(answer.expiresAt?{expiresAt:answer.expiresAt}:{}),...(answer.stance===false?{stance:false}:{}),...(answer.book===true?{book:true}:{})}}
      else state={state:'refused',code:answer.code}
    }catch{
      nextCheck=clock()+retryMs
      if(state.state!=='granted'||clock()-grantedAt>=graceMs)state={state:'unverified'}
    }
    return granted()
  }
  return {
    present:!!key,
    /** Whether the licence turns the stance on: one that carries something else alone does not. */
    granted,
    has,
    /** Resolves to whether the licence is granted, asking the service when the last answer is stale. Never rejects. */
    check(signal){
      if(!wellFormed||!cloud?.configured?.()||typeof cloud.license!=='function'||clock()<nextCheck)return Promise.resolve(granted())
      return pending??=ask(signal).finally(()=>{pending=undefined})
    },
    /** For the owner's settings: where the licence stands, never the licence itself. */
    status:()=>ended()?{state:'refused',code:'LICENSE_EXPIRED'}:{...state},
  }
}

// The licence of a plugin row, kept beside the row and not on it: the row is DSH's to save.
const held=new WeakMap()
export const holdLicense=(config,license)=>{if(config&&typeof config==='object')held.set(config,license)}
export const licenseOf=config=>config&&typeof config==='object'?held.get(config):undefined

/**
 * Whether a study states a direction (偏多, 中性 or 偏空): only when the
 * operator's row says `stance: true`, or the installation holds a licence the
 * service has granted. Without either a study sums up the points for and
 * against and leaves the conclusion to the reader.
 */
export const statesStance=config=>config?.stance===true||licenseOf(config)?.granted()===true
/** Whether the installation keeps books: only by a licence that carries it, never by the row. */
export const keepsBook=config=>licenseOf(config)?.has('book')===true
