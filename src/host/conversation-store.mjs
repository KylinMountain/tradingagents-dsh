import { randomUUID } from 'node:crypto'
import { closeSync, existsSync, lstatSync, mkdirSync, openSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// One private, owner-only conversation per plugin receipt directory. No keys, tokens,
// authentication headers or filesystem paths are accepted from the model or client.
const fields='seq,requestId,text,createdAt,status,reply,code,symbol,asOf,runId,jobId'
const active="symbol IS NOT NULL AND status IN ('starting','running','reconciliation_needed')"
const openPrompt="symbol IS NULL AND status IN ('thinking','reconciliation_needed')"
export function conversationStore(dir) {
  const path=typeof dir==='string'&&isAbsolute(dir)?join(dir,'conversation.sqlite'):undefined
  let db,closed=false
  function open(create=false) {
    if(closed)throw Error('Conversation store is closed')
    if(db)return db
    if(!path||(!create&&!existsSync(path)))return
    if(create){
      mkdirSync(dir,{mode:0o700,recursive:true})
      try{closeSync(openSync(path,'wx',0o600))}catch(error){if(error.code!=='EEXIST')throw error}
    }
    const file=lstatSync(path)
    if(!file.isFile()||file.nlink!==1||process.platform!=='win32'&&(file.mode&0o077)!==0)
      throw Error('Unsafe conversation store')
    const connection=new DatabaseSync(path,{timeout:1000})
    try{
      connection.exec('PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;')
      connection.exec('CREATE TABLE IF NOT EXISTS ownerSession (id INTEGER PRIMARY KEY CHECK(id=1), nativeId TEXT NOT NULL, bound INTEGER NOT NULL) STRICT;'+
        'CREATE TABLE IF NOT EXISTS turns ('+
        'seq INTEGER PRIMARY KEY, requestId TEXT NOT NULL UNIQUE, rpcId TEXT NOT NULL UNIQUE,'+
        'jobId TEXT NOT NULL UNIQUE, text TEXT NOT NULL, createdAt TEXT NOT NULL, status TEXT NOT NULL,'+
        'reply TEXT, code TEXT, symbol TEXT, asOf TEXT, evidenceVersion TEXT, pinnedEvidence TEXT, runId TEXT UNIQUE) STRICT;'+
        'CREATE UNIQUE INDEX IF NOT EXISTS one_running_study ON turns((1)) WHERE '+active+';'+
        'CREATE TABLE IF NOT EXISTS replyGrant (rpcId TEXT PRIMARY KEY, turn INTEGER NOT NULL, step INTEGER NOT NULL) STRICT;'+
        // What the page draws beside an answer; reads counts what has gone into it, so the page knows when to read it again.
        'CREATE TABLE IF NOT EXISTS answerCards (requestId TEXT PRIMARY KEY, reads INTEGER NOT NULL, value TEXT NOT NULL) STRICT;')
      db=connection
      return db
    }catch(error){connection.close();throw error}
  }
  return {
    configured:!!path,
    /** The first admitted message elects a foreground DSH identity, never a browser-selected id. */
    session(){
      return open()?.prepare('SELECT nativeId FROM ownerSession WHERE id=1').get()?.nativeId
    },
    boundSession(){
      return open()?.prepare('SELECT nativeId FROM ownerSession WHERE id=1 AND bound=1').get()?.nativeId
    },
    reserveSession(){
      const proposed=randomUUID()
      const result=open(true).prepare('INSERT OR IGNORE INTO ownerSession VALUES(1,?,0)').run(proposed)
      const {nativeId:id,bound}=open().prepare('SELECT nativeId,bound FROM ownerSession WHERE id=1').get()
      return {fresh:result.changes===1,id,bound:!!bound}
    },
    bind(id){
      open().prepare('UPDATE ownerSession SET bound=1 WHERE id=1 AND nativeId=?').run(id)
    },
    openPrompts(){
      return open()?.prepare('SELECT rpcId FROM turns WHERE '+openPrompt).all()??[]
    },
    lookup(requestId){
      return open()?.prepare('SELECT '+fields+' FROM turns WHERE requestId=?').get(requestId)
    },
    byRpc(rpcId){
      return open()?.prepare('SELECT '+fields+' FROM turns WHERE rpcId=?').get(rpcId)
    },
    turns(){
      return open()?.prepare('SELECT '+fields+' FROM turns ORDER BY seq').all()??[]
    },
    submit({requestId,text}){
      // rpcId identifies the native turn; jobId is private to the background runner.
      // Neither can be chosen by the prompt. Losing an HTTP response reuses this row.
      return open(true).prepare('INSERT INTO turns(requestId,rpcId,jobId,text,createdAt,status) VALUES(?,?,?,?,?,?) '+
        'ON CONFLICT(requestId) DO NOTHING RETURNING rpcId')
        .get(requestId,randomUUID(),randomUUID(),text,new Date().toISOString(),'thinking')
    },
    endTurn(rpcId,status,reply=null,code=null){
      return open().prepare('UPDATE turns SET status=?,reply=?,code=? WHERE rpcId=? AND '+openPrompt)
        .run(status,reply,code,rpcId).changes===1
    },
    grantReply(rpcId,turn,step){
      return open().prepare('INSERT INTO replyGrant SELECT rpcId,?,? FROM turns WHERE rpcId=? AND '+openPrompt+
        ' ON CONFLICT(rpcId) DO NOTHING').run(turn,step,rpcId).changes===1
    },
    replyGrant(rpcId){
      return open()?.prepare('SELECT turn,step FROM replyGrant WHERE rpcId=?').get(rpcId)
    },
    cards(requestId){
      const row=open()?.prepare('SELECT value FROM answerCards WHERE requestId=?').get(requestId)
      return row&&JSON.parse(row.value)
    },
    saveCards(requestId,value){
      open().prepare('INSERT INTO answerCards VALUES(?,1,?) ON CONFLICT(requestId) DO UPDATE SET reads=reads+1,value=excluded.value')
        .run(requestId,JSON.stringify(value))
    },
    cardReads(){
      return new Map((open()?.prepare('SELECT requestId,reads FROM answerCards').all()??[]).map(row=>[row.requestId,row.reads]))
    },
    enqueue(rpcId,{symbol,asOf},{evidenceVersion,pinnedEvidence}) {
      return open().prepare("UPDATE turns SET status='queued',code=NULL,symbol=?,asOf=?,evidenceVersion=?,pinnedEvidence=? WHERE rpcId=? AND "+openPrompt+
        ' AND NOT EXISTS (SELECT 1 FROM replyGrant WHERE replyGrant.rpcId=turns.rpcId)')
        .run(symbol,asOf,evidenceVersion,JSON.stringify(pinnedEvidence),rpcId).changes===1
    },
    active(){
      return open()?.prepare('SELECT '+fields+' FROM turns WHERE '+active).get()
    },
    pending(){
      return !!open()?.prepare("SELECT 1 FROM turns WHERE status='queued' LIMIT 1").get()
    },
    claimResume(row){
      // The failed turn keeps its job, run and place in the transcript.
      return open().prepare("UPDATE turns SET status='starting',code=? WHERE seq=? AND runId=? AND status='failed' AND code=? "+
        "AND NOT EXISTS(SELECT 1 FROM turns WHERE "+active+" OR status='queued')")
        .run('RESUMING_'+Date.now(),row.seq,row.runId,row.code).changes===1
    },
    claim(){
      // One atomic SQL statement, even with multiple plugin instances. Only the writer
      // that won the transition may call service.start; ambiguous claims never replay.
      return open()?.prepare("UPDATE turns SET status='starting' WHERE seq=("+
        "SELECT seq FROM turns WHERE status='queued' ORDER BY seq LIMIT 1) "+
        'AND NOT EXISTS(SELECT 1 FROM turns WHERE '+active+') RETURNING '+fields+',pinnedEvidence,evidenceVersion').get()
    },
    move(row,status,{runId,code,reply}={}){
      return open().prepare("UPDATE turns SET status=?,runId=coalesce(runId,?),code=?,reply=?,"+
        "pinnedEvidence=CASE WHEN ? IN ('completed','failed','running') THEN NULL ELSE pinnedEvidence END "+
        "WHERE seq=? AND status=? AND (runId IS NULL OR runId=?)")
        .run(status,runId??row.runId??null,code??null,reply??null,status,row.seq,row.status,runId??row.runId??null).changes===1
    },
    close(){closed=true;db?.close();db=undefined},
  }
}
