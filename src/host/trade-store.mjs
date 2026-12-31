import { closeSync, existsSync, lstatSync, mkdirSync, openSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { sameRows } from './trade-rebuild.mjs'

// The trades a person really made, in trades.sqlite of the data directory: one row a trade, as they entered it. They are
// the person's own and stay in this file; a row is added, written over or taken out only when they say so. Each change
// is one statement or one transaction, so two plugins at the same file leave it whole.
const schema='CREATE TABLE IF NOT EXISTS trades (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, side TEXT NOT NULL,'+
  'price REAL NOT NULL, shares INTEGER NOT NULL, fees REAL, note TEXT, source TEXT NOT NULL, addedAt TEXT NOT NULL, changedAt TEXT) STRICT;'+
  'CREATE INDEX IF NOT EXISTS trades_by_day ON trades(date,id);'
const fields='id,date,code,name,side,price,shares,fees,note,source,addedAt,changedAt'
export const tradesMost=5000

export function tradeStore(dir){
  const path=typeof dir==='string'&&isAbsolute(dir)?join(dir,'trades.sqlite'):undefined
  let db,closed=false
  function open(create=false){
    if(closed)throw Error('Trade store is closed')
    if(db)return db
    if(!path||(!create&&!existsSync(path)))return
    if(create){
      mkdirSync(dir,{mode:0o700,recursive:true})
      try{closeSync(openSync(path,'wx',0o600))}catch(error){if(error.code!=='EEXIST')throw error}
    }
    const file=lstatSync(path)
    if(!file.isFile()||file.nlink!==1||process.platform!=='win32'&&(file.mode&0o077)!==0)throw Error('Unsafe trade store')
    const connection=new DatabaseSync(path,{timeout:5000})
    try{
      connection.exec('PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;')
      connection.exec(schema)
      db=connection
      return db
    }catch(error){connection.close();throw error}
  }
  // What was left empty is not there at all.
  const row=found=>found&&Object.fromEntries(Object.entries(found).filter(([,value])=>value!==null))
  const all=()=>(open()?.prepare('SELECT '+fields+' FROM trades ORDER BY date,id').all()??[]).map(row)
  function together(work){
    const connection=open(true)
    connection.exec('BEGIN IMMEDIATE')
    try{
      const done=work(connection)
      connection.exec('COMMIT')
      return done
    }catch(error){connection.exec('ROLLBACK');throw error}
  }
  return {
    configured:!!path,
    /** Every row, the oldest day first. */
    all,
    /**
     * One more row: {id}. A row that says what another says already is kept only when `again` says it is meant:
     * else {same:[ids]} and nothing is written. {full:true} when the record holds as many as it may.
     */
    add({date,code,name,side,price,shares,fees,note,source},at,again=false){
      return together(connection=>{
        const rows=all(), same=sameRows(rows,{date,code,side,price,shares})
        if(same.length&&!again)return {same:same.map(one=>one.id)}
        if(rows.length>=tradesMost)return {full:true}
        return {id:Number(connection.prepare('INSERT INTO trades(date,code,name,side,price,shares,fees,note,source,addedAt) VALUES(?,?,?,?,?,?,?,?,?,?) RETURNING id')
          .get(date,code,name,side,price,shares,fees??null,note??null,source,at).id)}
      })
    },
    /** A row written over, where it came from kept. False when it is no longer there. */
    edit(id,{date,code,name,side,price,shares,fees,note},at){
      return open()?.prepare('UPDATE trades SET date=?,code=?,name=?,side=?,price=?,shares=?,fees=?,note=?,changedAt=? WHERE id=?')
        .run(date,code,name,side,price,shares,fees??null,note??null,at,id).changes===1
    },
    remove(id){return open()?.prepare('DELETE FROM trades WHERE id=?').run(id).changes===1},
    close(){closed=true;db?.close();db=undefined},
  }
}
