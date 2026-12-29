export const seatStreamPath='/api/tradingagents/research/seat-stream'
// The owner sees the tail of what a seat is thinking or writing, not all of it.
export const seatTail=600

/**
 * The readable part of a seat's reply while it is still being written. A seat
 * answers with one JSON object whose "text" is its statement, so the preview
 * is that string as far as it has come. `done` says the string is closed.
 */
export function partialText(json){
  const key=/"text"\s*:\s*"/.exec(json)
  if(!key)return {text:'',done:false}
  let out=''
  for(let i=key.index+key[0].length;i<json.length;i++){
    const c=json[i]
    if(c==='"')return {text:out,done:true}
    if(c!=='\\'){out+=c;continue}
    const next=json[++i]
    if(next===undefined)break // the escape is still on its way
    if(next==='u'){
      const hex=json.slice(i+1,i+5)
      if(hex.length<4)break
      if(/^[0-9a-fA-F]{4}$/.test(hex))out+=String.fromCharCode(parseInt(hex,16))
      i+=4
    }else out+=next==='n'?'\n':next==='t'?'\t':next==='r'||next==='b'||next==='f'?'':next
  }
  return {text:out,done:false}
}

const tail=text=>text.length>seatTail?text.slice(-seatTail):text

/**
 * What each working seat is thinking and writing right now, for the owner to
 * watch. It holds only the current attempt of each watched child session and
 * sends the tail as a replacing snapshot; nothing here is a study's record.
 */
export function seatStream({interval=120,clock=Date.now}={}){
  const watched=new Map() // child session id -> seat
  const clients=new Set()
  let closed=false,flush,last=''
  // A seat that has said nothing yet is at work too: it comes after those that speak, with how long it has waited.
  const snapshot=()=>({seats:[...watched.values()].sort((a,b)=>!!b.text-!!a.text||b.at-a.at)
    .map(({runId,role,phase,text,at,held})=>text?{runId,role,phase,text}
      :{runId,role,phase:held?'held':'waiting',text:'',since:new Date(at).toISOString()})})
  function send(client,value){
    // One latest snapshot waits while a subscriber drains; older ones are dropped.
    if(client.blocked){client.pending=value;return}
    try{
      if(!client.res.write('data: '+value+'\n\n')){
        client.blocked=true
        client.res.once('drain',client.drain)
      }
    }catch{client.close()}
  }
  function broadcast(){
    clearTimeout(flush)
    flush=undefined
    const value=JSON.stringify(snapshot())
    if(value===last)return
    last=value
    for(const client of clients)send(client,value)
  }
  function publish(now=false){
    if(now){broadcast();return}
    if(!flush){
      flush=setTimeout(broadcast,interval)
      flush.unref?.()
    }
  }
  function show(seat,phase,text){
    seat.phase=phase
    seat.text=tail(text)
    seat.at=clock()
    publish()
  }
  return {
    /** Start showing a child session as a seat of a study. */
    watch(sessionId,{runId,role}){
      if(closed||typeof sessionId!=='string'||!sessionId)return
      watched.set(sessionId,{runId,role,phase:'thinking',text:'',at:clock()})
      publish()
    },
    /** A seat whose model could not answer, until it is asked again. */
    hold(sessionId,{runId,role}){
      if(closed||typeof sessionId!=='string'||!sessionId)return
      watched.set(sessionId,{runId,role,phase:'thinking',text:'',at:clock(),held:true})
      publish()
    },
    unwatch(sessionId){
      if(watched.delete(sessionId))publish(true)
    },
    // Frames of one attempt arrive in order: start, chunks with a dense index,
    // end. A gap means a misassembled prefix, so the attempt is dropped.
    accept(sessionId,frame){
      const seat=watched.get(sessionId)
      if(!seat||!frame)return
      if(frame.type==='start'){
        // A new attempt replaces what the one before it showed once it says something.
        seat.attempt={id:frame.attemptId,index:0,thinking:'',writing:''}
        return
      }
      const attempt=seat.attempt
      if(!attempt||attempt.id!==frame.attemptId)return
      if(frame.type==='end'){seat.attempt=undefined;return}
      if(frame.type!=='chunk')return
      if(frame.index!==attempt.index){
        seat.attempt=undefined
        if(seat.text){seat.text='';seat.at=clock();publish()}
        return
      }
      attempt.index++
      const chunk=frame.chunk
      if(typeof chunk?.text!=='string'||!chunk.text)return
      if(chunk.type==='reasoning-delta'){
        attempt.thinking=tail(attempt.thinking+chunk.text)
        if(!attempt.writing)show(seat,'thinking',attempt.thinking)
      }else if(chunk.type==='text-delta'){
        // Keep the whole reply: its statement can sit anywhere in the object.
        if(attempt.writing.length<60_000)attempt.writing+=chunk.text
        const {text,done}=partialText(attempt.writing)
        if(text)show(seat,done?'sorting':'writing',text)
      }
    },
    attach(res,signal){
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
      send(client,JSON.stringify(snapshot()))
      return true
    },
    close(){
      closed=true
      clearTimeout(flush)
      watched.clear()
      for(const client of clients)client.close()
    },
  }
}
