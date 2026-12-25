export const replyStreamPath='/api/tradingagents/conversation/reply-stream'
export const maxReplyLength=8000
export const toolFreeHeader=header=>!!header&&(!Object.hasOwn(header,'tools')||
  Array.isArray(header.tools)&&header.tools.length===0)
// Desktop keeps advertising its built-in CUA tool after restrict({allow:[]}).
// The step is still public: a call to that tool withdraws what was shown.
export const desktopHeader=header=>Array.isArray(header?.tools)&&header.tools.length===1&&
  header.tools[0]?.name==='cua_run_code'

// Hold only the current public attempt. Never proxy a native journal/chunk,
// expose attempt IDs, or replay the private tools/reasoning prefix on reconnect.
export function replyStream({interval=64}={}) {
  let grant,current,closed=false,flush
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
    const update=!!current?.text&&coalesce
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
      // Also replaces the previous settled marker, stale once a response starts.
      publish({requestId:next.requestId,phase:'writing'})
      return true
    },
    // What the assistant is doing before it has any public text to show.
    phase(requestId,phase) {
      if(!closed&&!grant)publish({requestId,phase})
    },
    // A live permit exists for one authenticated Agent and one exact native
    // turn+step. A retry replaces its previous prefix from character zero.
    accept(agent,frame) {
      if(!grant||grant.agent!==agent||grant.blocked||!frame||
        !Number.isSafeInteger(frame.revision)||frame.revision<=(grant.revision??0))return
      if(frame.type==='start'){
        if(frame.turn!==grant.turn||frame.step!==grant.step||
          !(toolFreeHeader(agent.session.requestHeader())||desktopHeader(agent.session.requestHeader())))return
        grant.revision=frame.revision
        grant.attempt={id:frame.attemptId,index:0,text:''}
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
      if(chunk?.type!=='text-delta'||typeof chunk.text!=='string'||!chunk.text)return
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
      if(!grant||(session&&grant.agent.session!==session))return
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
