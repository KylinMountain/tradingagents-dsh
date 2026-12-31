import { randomUUID } from 'node:crypto'
import { closeSync, existsSync, lstatSync, mkdirSync, openSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { cents } from './book-rules.mjs'

// The books, in book.sqlite of the data directory: what was opened, each day's list, the orders, the trades, what is
// held and each session's mark. Nothing is taken out; an order's state, a holding and whether a mark was decided on are
// all that is written over. A session is settled in one transaction that begins by writing its mark, and decided on in
// one that begins by claiming it, so that of two plugins at the same session only one writes, and a plugin that stops
// between the two goes on from the mark.
const schema=
  'CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, strategy TEXT NOT NULL, name TEXT NOT NULL, rule TEXT NOT NULL, settings TEXT NOT NULL,'+
  'costs TEXT NOT NULL, opened TEXT NOT NULL, closed TEXT, closedWhy TEXT, frozen TEXT) STRICT;'+
  'CREATE UNIQUE INDEX IF NOT EXISTS one_open_book ON accounts(strategy) WHERE closed IS NULL;'+
  'CREATE TABLE IF NOT EXISTS lists (account TEXT NOT NULL, session TEXT NOT NULL, recordedAt TEXT NOT NULL, late INTEGER NOT NULL, rule TEXT NOT NULL,'+
  'stocks TEXT NOT NULL, PRIMARY KEY(account,session)) STRICT;'+
  'CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, account TEXT NOT NULL, side TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,'+
  'decided TEXT NOT NULL, reason TEXT NOT NULL, budget INTEGER, state TEXT NOT NULL, why TEXT, UNIQUE(account,decided,side,code)) STRICT;'+
  'CREATE TABLE IF NOT EXISTS trades (seq INTEGER PRIMARY KEY, orderId INTEGER NOT NULL UNIQUE, account TEXT NOT NULL, session TEXT NOT NULL, side TEXT NOT NULL, code TEXT NOT NULL,'+
  'price REAL NOT NULL, shares REAL NOT NULL, amount INTEGER NOT NULL, commission INTEGER NOT NULL, stamp INTEGER NOT NULL, transfer INTEGER NOT NULL,'+
  'slippage INTEGER NOT NULL, cash INTEGER NOT NULL) STRICT;'+
  'CREATE TABLE IF NOT EXISTS holdings (id INTEGER PRIMARY KEY, account TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, lot REAL NOT NULL,'+
  'shares REAL NOT NULL, cost REAL NOT NULL, bought TEXT NOT NULL, held INTEGER NOT NULL, high REAL NOT NULL, last REAL NOT NULL, adj REAL, adj0 REAL,'+
  'traded INTEGER NOT NULL, sold TEXT, UNIQUE(account,code,bought)) STRICT;'+
  'CREATE UNIQUE INDEX IF NOT EXISTS one_holding ON holdings(account,code) WHERE sold IS NULL;'+
  'CREATE TABLE IF NOT EXISTS marks (account TEXT NOT NULL, session TEXT NOT NULL, cash INTEGER NOT NULL, value INTEGER NOT NULL, equity INTEGER NOT NULL,'+
  'ewPct REAL, stale INTEGER NOT NULL, decided INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(account,session)) STRICT;'
const over="state IN ('done','cancelled')"

export function bookStore(dir){
  const path=typeof dir==='string'&&isAbsolute(dir)?join(dir,'book.sqlite'):undefined
  let db,closed=false
  function open(create=false){
    if(closed)throw Error('Book store is closed')
    if(db)return db
    if(!path||(!create&&!existsSync(path)))return
    if(create){
      mkdirSync(dir,{mode:0o700,recursive:true})
      try{closeSync(openSync(path,'wx',0o600))}catch(error){if(error.code!=='EEXIST')throw error}
    }
    const file=lstatSync(path)
    if(!file.isFile()||file.nlink!==1||process.platform!=='win32'&&(file.mode&0o077)!==0)throw Error('Unsafe book store')
    const connection=new DatabaseSync(path,{timeout:5000})
    try{
      connection.exec('PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;')
      connection.exec(schema)
      db=connection
      return db
    }catch(error){connection.close();throw error}
  }
  /** All of it or none: whoever else is writing is waited for, and a rule of the tables that is broken undoes the whole. */
  function together(work){
    const connection=open()
    connection.exec('BEGIN IMMEDIATE')
    try{
      const done=work(connection)
      connection.exec(done?'COMMIT':'ROLLBACK')
      return done
    }catch(error){
      connection.exec('ROLLBACK')
      if(error?.code==='ERR_SQLITE_ERROR'&&/constraint/i.test(error.message??''))return false
      throw error
    }
  }
  const account=row=>row&&{...row,rule:JSON.parse(row.rule),settings:JSON.parse(row.settings),costs:JSON.parse(row.costs)}
  const holding=({traded,...row})=>({...row,traded:!!traded})
  const last=id=>{
    const row=open()?.prepare('SELECT * FROM marks WHERE account=? ORDER BY session DESC LIMIT 1').get(id)
    return row&&{...row,decided:!!row.decided}
  }
  return {
    configured:!!path,
    accounts(){return (open()?.prepare('SELECT * FROM accounts ORDER BY opened').all()??[]).map(account)},
    account(id){return account(open()?.prepare('SELECT * FROM accounts WHERE id=?').get(id))},
    /** A book for a strategy that has none open: its id, or nothing when it has one. */
    openAccount({strategy,name,rule,settings,costs,opened}){
      return open(true).prepare('INSERT INTO accounts(id,strategy,name,rule,settings,costs,opened) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id')
        .get(randomUUID(),strategy,name,JSON.stringify(rule),JSON.stringify(settings),JSON.stringify(costs),opened)?.id
    },
    closeAccount(id,at,why){
      return open()?.prepare('UPDATE accounts SET closed=?,closedWhy=? WHERE id=? AND closed IS NULL').run(at,why,id).changes===1
    },
    /** Stopped where it stands, with why: a check that failed is not carried on from. */
    freeze(id,why){open().prepare('UPDATE accounts SET frozen=? WHERE id=? AND frozen IS NULL').run(why,id)},
    /** A session's list, kept once: whoever records it first has recorded it. */
    recordList(id,{session,recordedAt,late,rule,stocks}){
      return open().prepare('INSERT INTO lists VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING').run(id,session,recordedAt,late?1:0,JSON.stringify(rule),JSON.stringify(stocks)).changes===1
    },
    list(id,session){
      const row=open()?.prepare('SELECT * FROM lists WHERE account=? AND session=?').get(id,session)
      return row&&{session,recordedAt:row.recordedAt,late:!!row.late,rule:JSON.parse(row.rule),stocks:JSON.parse(row.stocks)}
    },
    lists(id,most=60){
      return (open()?.prepare('SELECT * FROM lists WHERE account=? ORDER BY session DESC LIMIT ?').all(id,most)??[])
        .map(row=>({session:row.session,recordedAt:row.recordedAt,late:!!row.late,rule:JSON.parse(row.rule),stocks:JSON.parse(row.stocks)}))
    },
    /** Where an account stands: its cash, what it holds, the orders not yet over, and its newest mark. */
    state(id,capital){
      const mark=last(id)
      return {cash:mark?mark.cash:cents(capital),last:mark,
        holdings:(open()?.prepare('SELECT * FROM holdings WHERE account=? AND sold IS NULL ORDER BY id').all(id)??[]).map(holding),
        orders:open()?.prepare('SELECT id,side,code,name,decided,reason,budget,state FROM orders WHERE account=? AND NOT '+over+' ORDER BY id').all(id)??[]}
    },
    /** A session as the rules settled it, after the session `after` and no other. False when it is settled already, here or by another plugin. */
    settle(id,after,{state,trades,orders,sold,mark}){
      return together(connection=>{
        const newest=last(id)
        if(newest?.session!==after||newest&&!newest.decided)return false
        connection.prepare('INSERT INTO marks VALUES(?,?,?,?,?,?,?,0)').run(id,mark.session,mark.cash,mark.value,mark.equity,mark.ewPct,mark.stale)
        const move=connection.prepare('UPDATE orders SET state=?,why=? WHERE id=? AND account=? AND NOT '+over)
        for(const order of orders)if(move.run(order.state,order.why??null,order.id,id).changes!==1)return false
        const write=connection.prepare('INSERT INTO trades(orderId,account,session,side,code,price,shares,amount,commission,stamp,transfer,slippage,cash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
        for(const t of trades)write.run(t.order,id,t.session,t.side,t.code,t.price,t.shares,t.amount,t.commission,t.stamp,t.transfer,t.slippage,t.cash)
        const end=connection.prepare('UPDATE holdings SET shares=?,cost=?,adj=?,sold=? WHERE account=? AND code=? AND sold IS NULL')
        for(const h of sold)if(end.run(h.shares,h.cost,h.adj,h.sold,id,h.code).changes!==1)return false
        const keep=connection.prepare('INSERT INTO holdings(account,code,name,lot,shares,cost,bought,held,high,last,adj,adj0,traded) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) '+
          'ON CONFLICT(account,code) WHERE sold IS NULL DO UPDATE SET shares=excluded.shares,cost=excluded.cost,held=excluded.held,high=excluded.high,last=excluded.last,adj=excluded.adj,adj0=excluded.adj0,traded=excluded.traded')
        for(const h of state.holdings)keep.run(id,h.code,h.name,h.lot,h.shares,h.cost,h.bought,h.held,h.high,h.last,h.adj,h.adj0,h.traded?1:0)
        return true
      })
    },
    /** The orders a settled session's close makes. False when they are made already. */
    decide(id,session,orders){
      return together(connection=>{
        if(connection.prepare('UPDATE marks SET decided=1 WHERE account=? AND session=? AND decided=0').run(id,session).changes!==1)return false
        const write=connection.prepare("INSERT INTO orders(account,side,code,name,decided,reason,budget,state) VALUES(?,?,?,?,?,?,?,'waiting')")
        for(const o of orders)write.run(id,o.side,o.code,o.name,o.decided,o.reason,o.budget??null)
        return true
      })
    },
    marks(id){return (open()?.prepare('SELECT session,cash,value,equity,ewPct,stale,decided FROM marks WHERE account=? ORDER BY session').all(id)??[]).map(row=>({...row,decided:!!row.decided}))},
    orders(id){return open()?.prepare('SELECT id,side,code,name,decided,reason,budget,state,why FROM orders WHERE account=? ORDER BY id').all(id)??[]},
    /** Every trade in the order it was done, with why and when its order was made. */
    trades(id){
      return open()?.prepare('SELECT t.orderId AS "order",t.session,t.side,t.code,o.name,t.price,t.shares,t.amount,t.commission,t.stamp,t.transfer,t.slippage,t.cash,o.reason,o.decided '+
        'FROM trades t JOIN orders o ON o.id=t.orderId WHERE t.account=? ORDER BY t.seq').all(id)??[]
    },
    /** Every holding there was, one sold with its day. */
    positions(id){return (open()?.prepare('SELECT * FROM holdings WHERE account=? ORDER BY id').all(id)??[]).map(holding)},
    close(){closed=true;db?.close();db=undefined},
  }
}
