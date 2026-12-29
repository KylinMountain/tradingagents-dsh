export const replyStreamPath='/api/tradingagents/conversation/reply-stream'
export const maxReplyLength=8000
// The owner sees the end of what the assistant is thinking, as of a seat at work (seat-stream.mjs), not all of it.
export const thinkingTail=600
const tail=text=>text.length>thinkingTail?text.slice(-thinkingTail):text
export const toolFreeHeader=header=>!!header&&(!Object.hasOwn(header,'tools')||
  Array.isArray(header.tools)&&header.tools.length===0)
// Desktop keeps advertising its built-in CUA tool after restrict({allow:[]}).
// The step is still public: a call to that tool withdraws what was shown.
export const desktopHeader=header=>Array.isArray(header?.tools)&&header.tools.length===1&&
  header.tools[0]?.name==='cua_run_code'

// Hold only the current public attempt. Never proxy a native journal/chunk,
// expose attempt IDs, or replay the private tool calls on reconnect. While the
// assistant has no public text yet, the owner is shown the end of what it is
// thinking, so a wait is not a blank: `turnOf(agent)` names the open owner
// message an agent is at work on, and no other agent's thinking is shown.
export function replyStream({interval=64,turnOf}={}) {
  let grant,current,closed=false,flush,thinker
  // The steps before the public one: the assistant deciding what to read. A
  // study's seats stream here too while the owner talks, so each agent's
  // step is followed apart, and only the conversation's own is ever shown.
  const musings=new Map()
  function muse(agent,frame) {
    if(frame.type==='start'){
      if(!musings.has(agent)&&musings.size>=64)musings.delete(musings.keys().next().value)
      musings.set(agent,{id:frame.attemptId,index:0,text:''})
      return
    }
    const step=musings.get(agent)
    if(!step||step.id!==frame.attemptId)return
    if(frame.type!=='chunk'||frame.index!==step.index){musings.delete(agent);return}
    step.index++
    const chunk=frame.chunk
    // What it writes before the public step is a draft no one is shown whole, and is thinking too.
    if(chunk?.type!=='reasoning-delta'&&chunk?.type!=='text-delta'||typeof chunk.text!=='string'||!chunk.text)return
    // Asked once per step, at its first words: by then the turn is in the session's journal.
    if(step.requestId===undefined){
      try{step.requestId=turnOf?.(agent)??null}catch{step.requestId=null}
    }
    if(!step.requestId)return
    step.text=tail(step.text+chunk.text)
    thinker=agent.session
    publish({requestId:step.requestId,thinking:step.text},true)
  }
  // A step's thinking stays with what the assistant goes on to do, until it thinks again or answers. It can come all at
  // once and be over in a moment, and would be gone before it was read.
  const doing=(requestId,phase)=>({requestId,phase,...(current?.requestId===requestId&&current.thinking&&{thinking:current.thinking})})
  const clients=new Set()
  function send(client,value) {
    // Keep one latest replacement while a subscriber drains, not tokens or
    // old snapshots. Drop registered listeners when that client disconnects.
    if(client.blocked){client.pending=value;return}
    try {
      if(!client.res.write('data: '+JSON.stringify(value)+'\n\n')){
        client.blocked=true
        client.res.once('drain',client.drain)
      }
    }catch{client.close()}
  }
  function broadcast(){
    clearTimeout(flush)
    flush=undefined
    for(const client of clients)send(client,current??{})
  }
  function publish(value,coalesce=false) {
    // Words of one kind follow each other at the interval; the reply's first word does not wait behind the thinking, nor do a new step's.
    const update=coalesce&&!!(value?.text?current?.text:current?.thinking&&!current.phase)
    current=value
    if(!update){broadcast();return}
    if(!flush){
      flush=setTimeout(broadcast,interval)
      flush.unref?.()
    }
  }
  return {
    attach(res,signal) {
      if(closed||signal?.aborted||clients.size>=8)return false
      res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8',
        'Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no'})
      const client={res,close:()=>{cleanup();try{res.end()}catch{/* Already disconnected. */}},
        drain:()=>{
          client.blocked=false
          const pending=client.pending
          client.pending=undefined
          if(pending)send(client,pending)
        }}
      const cleanup=()=>{
        clients.delete(client)
        signal?.removeEventListener('abort',client.close)
        res.off('close',cleanup)
        res.off('drain',client.drain)
      }
      res.on('close',cleanup)
      signal?.addEventListener('abort',client.close,{once:true})
      clients.add(client)
      send(client,current??{})
      return true
    },
    arm(next) {
      if(closed||grant)return false
      grant=next
      musings.delete(next.agent)
      thinker=undefined
      // Also replaces the previous settled marker, stale once a response starts.
      publish(doing(next.requestId,'writing'))
      return true
    },
    // What the assistant is doing before it has any public text to show.
    phase(requestId,phase) {
      if(!closed&&!grant)publish(doing(requestId,phase))
    },
    // A live permit exists for one authenticated Agent and one exact native
    // turn+step. A retry replaces its previous prefix from character zero.
    accept(agent,frame) {
      if(closed||!frame)return
      if(!grant){muse(agent,frame);return}
      if(grant.agent!==agent||grant.blocked||
        !Number.isSafeInteger(frame.revision)||frame.revision<=(grant.revision??0))return
      if(frame.type==='start'){
        if(frame.turn!==grant.turn||frame.step!==grant.step||
          !(toolFreeHeader(agent.session.requestHeader())||desktopHeader(agent.session.requestHeader())))return
        grant.revision=frame.revision
        grant.attempt={id:frame.attemptId,index:0,text:'',thinking:''}
        if(current?.text)publish(undefined)
        return
      }
      const attempt=grant.attempt
      if(!attempt||attempt.id!==frame.attemptId)return
      // rc.2 allocates one per-Agent revision per start/chunk/end, and a dense
      // per-attempt chunk index (end carries the next index). Never retain a
      // possibly misassembled prefix after a gap, nor accept old frames.
      const contiguous=frame.revision===grant.revision+1&&frame.index===attempt.index
      grant.revision=frame.revision
      if(!contiguous){
        grant.attempt=undefined
        if(current)publish(undefined)
        return
      }
      if(frame.type==='end'){
        grant.attempt=undefined
        if((frame.outcome?.kind!=='committed'||frame.outcome.eventType!=='assistant/message')&&current)
          publish(undefined)
        // On a committed message keep the preview until the durable answer
        // has been published at turn/end. It is always the same response.
        return
      }
      if(frame.type!=='chunk')return
      attempt.index++
      const chunk=frame.chunk
      if(chunk?.type==='tool-call-delta'||chunk?.type==='block-start'&&chunk.blockType==='tool-call'||
        chunk?.type==='block-end'&&chunk.block?.type==='tool-call'){
        grant.blocked=true
        if(current)publish(undefined)
        return
      }
      if(typeof chunk?.text!=='string'||!chunk.text)return
      if(chunk.type==='reasoning-delta'){
        // Before the reply's first word. Once it has one, the reply is what is shown.
        attempt.thinking=tail(attempt.thinking+chunk.text)
        if(!attempt.text)publish({requestId:grant.requestId,thinking:attempt.thinking},true)
        return
      }
      if(chunk.type!=='text-delta')return
      if(attempt.text.length+chunk.text.length>maxReplyLength){
        grant.attempt=undefined
        if(current)publish(undefined)
        return
      }
      attempt.text+=chunk.text
      publish({requestId:grant.requestId,text:attempt.text},true)
    },
    // A steer or extra native step never inherits the original reply permit.
    observe(session,event) {
      if(grant?.agent.session!==session)return
      if(event.type==='user/message'&&!['runtime-context','model-selection'].includes(event.data.source?.kind)||
        event.type==='step/start'&&(event.data.turn!==grant.turn||event.data.step!==grant.step)||
        event.type==='tool/call'&&event.data.turn===grant.turn&&event.data.step===grant.step){
        grant.blocked=true
        if(current)publish(undefined)
      }
    },
    release(session,committed) {
      if(!grant){
        for(const agent of musings.keys())if(!session||agent.session===session)musings.delete(agent)
        // A turn that ended with no public reply (a study queued, a failure) leaves no thinking behind.
        if(thinker&&(!session||thinker===session)){
          thinker=undefined
          if(current?.thinking)publish(undefined)
        }
        return
      }
      if(session&&grant.agent.session!==session)return
      const {unmask,requestId,blocked}=grant
      grant=undefined
      publish(committed&&!blocked?{requestId,settled:true}:undefined)
      // On a later connection the transcript is the terminal authority. Do
      // not keep a stale settled marker as the next subscription's snapshot.
      current=undefined
      unmask()
    },
    close() {
      closed=true
      this.release()
      clearTimeout(flush)
      for(const client of clients)client.close()
    },
  }
}
