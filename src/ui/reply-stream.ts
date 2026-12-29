import type {Turn} from './conversation.ts'

/** What the assistant is reading (a study, the market, the boards, …), or `writing` the reply itself. */
export const replyPhases=['reading','market','boards','news','intraday','stock','watchlist','writing'] as const
export type ReplyPhase=typeof replyPhases[number]
/**
 * The text so far. While there is none, `phase` is what the assistant is
 * doing, or `thinking` the end of what it is thinking.
 */
export type ReplyPreview=Readonly<{requestId:string;text:string;phase?:ReplyPhase;thinking?:string}>
export type ReplyUpdate={kind:'reset'}|{kind:'preview';reply:ReplyPreview}|{kind:'settled';requestId:string}
export type ReplyStreamEnd='closed'|'unavailable'|'denied'
const endpoint='/api/tradingagents/conversation/reply-stream'
// The host's 8000 UTF-16 units can each be escaped as six JSON characters.
const maxFrame=64_000

export function parseReplyUpdate(data:string):ReplyUpdate|null {
  if(data.length>maxFrame)return null
  try{
    const value:unknown=JSON.parse(data)
    if(!value||typeof value!=='object'||Array.isArray(value))return null
    const {requestId,text,settled,phase,thinking}=value as Record<string,unknown>, count=Object.keys(value).length
    if(count===0)return {kind:'reset'}
    if(count!==2||typeof requestId!=='string'||!/^[a-zA-Z0-9_-]{12,128}$/.test(requestId))return null
    if(typeof text==='string'&&text.length>0&&text.length<=8000)return {kind:'preview',reply:{requestId,text}}
    if(typeof thinking==='string'&&thinking.length>0&&thinking.length<=600)return {kind:'preview',reply:{requestId,text:'',thinking}}
    if((replyPhases as readonly unknown[]).includes(phase))return {kind:'preview',reply:{requestId,text:'',phase:phase as ReplyPhase}}
    return settled===true?{kind:'settled',requestId}:null
  }catch{return null}
}

export const readReplyStream=(request:typeof fetch,emit:(event:ReplyUpdate)=>void,signal:AbortSignal)=>
  readEventStream(request,endpoint,data=>{const update=parseReplyUpdate(data);if(update)emit(update)},signal)

/**
 * Reads one server-sent event stream, handing each message's data to `emit`.
 * Native Web and dsh-app://app share fetch credentials and streaming Response bodies.
 */
export async function readEventStream(
  request:typeof fetch,path:string,emit:(data:string)=>void,signal:AbortSignal,
):Promise<ReplyStreamEnd>{
  const res=await request(path,{headers:{Accept:'text/event-stream'},signal,
    cache:'no-store',credentials:'same-origin',redirect:'error'})
  const mime=res.headers.get('Content-Type')?.split(';',1)[0].trim().toLowerCase()
  if(!res.ok||mime!=='text/event-stream'||!res.body){
    await res.body?.cancel().catch(()=>{})
    if(res.status===401||res.status===403)return 'denied'
    return res.status>=500||res.status===429?'closed':'unavailable'
  }
  const reader=res.body.getReader()
  const decoder=new TextDecoder()
  let buffer='',data='',eventType=''
  try{
    while(!signal.aborted){
      const {done,value}=await reader.read()
      if(done||signal.aborted)break
      buffer+=decoder.decode(value,{stream:true})
      let offset=0,end:number
      while((end=buffer.indexOf('\n',offset))>=0){
        if(end-offset>maxFrame)return 'unavailable'
        const line=buffer.slice(offset,end).replace(/\r$/,'')
        offset=end+1
        if(line===''){
          if(data&&(!eventType||eventType==='message')&&!signal.aborted)emit(data)
          data='';eventType=''
        }else if(line.startsWith('data:')){
          data+=(data?'\n':'')+line.slice(5).replace(/^ /,'')
          if(data.length>maxFrame)return 'unavailable'
        }else if(line.startsWith('event:'))eventType=line.slice(6).replace(/^ /,'')
      }
      buffer=buffer.slice(offset)
      if(buffer.length>maxFrame)return 'unavailable'
    }
    return 'closed'
  }finally{
    // No resuming an aborted counterparty or retaining its partial frame.
    await reader.cancel().catch(()=>{})
    reader.releaseLock()
  }
}

/** What the assistant is thinking while a turn waits for its first public word. Never part of the answer. */
export function liveThinkingFor(turn:Turn,reply:ReplyPreview|null):string|undefined{
  if(turn.reply||turn.runId||!reply?.thinking||reply.requestId!==turn.requestId||reply.text||turn.status!=='thinking')return
  return thinkingLine(reply.thinking)
}
/** The seconds a message has waited for the model's first word: none for the first few, nor where the clocks disagree. */
export function waitedSeconds(since:string,now:number):number|undefined{
  const seconds=Math.floor((now-Date.parse(since))/1000)
  return seconds>=3&&seconds<3600?seconds:undefined
}
/** The end of the thinking as running text: a few lines' worth, cut at the front. */
export function thinkingLine(text:string,max=96):string {
  const line=text.replace(/\s+/g,' ').trim()
  return line.length>max?'…'+line.slice(-max):line
}

/** The native durable answer always wins; no preview ever creates a transcript row. */
export function liveReplyFor(turn:Turn,reply:ReplyPreview|null):string|undefined{
  if(turn.reply||turn.runId||!reply||reply.requestId!==turn.requestId||
    !['sending','thinking'].includes(turn.status)||!reply.text.trim())return
  return reply.text
}
