import assert from 'node:assert/strict'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createScreenAuto, dueAt, retryMinutes } from '../../src/host/screen-auto.mjs'
import { screenResult } from '../../src/host/screen-rule.mjs'
import { createScreens } from '../../src/host/screens.mjs'

const at=text=>Date.parse(text.replace(' ','T')+':00+08:00')
const isoDay=ms=>new Date(ms+8*3_600_000).toISOString().slice(0,10)
const weekend=day=>[0,6].includes(new Date(day+'T00:00:00Z').getUTCDay())
const names={'300001.SZ':'甲','300002.SZ':'乙','600003.SH':'丙'}, [A,B,C]=Object.keys(names)
const rule={scope:{},where:[{field:'total_mv',max:200}]}

// The real store of rules under a fake clock and service. 2026-03-02 is a Monday; a session's figures are in from 16:05, or from late.
async function fixture(t,{on='2026-03-02 09:00',holidays=[],late={},lists={},total}={}){
  const dir=await mkdtemp(join(tmpdir(),'screen-auto-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const f={dir,now:at(on),asked:[],waits:[],settled:[],fail:undefined}
  const newest=ready=>{for(let ms=f.now;;ms-=86_400_000){const day=isoDay(ms);if(!weekend(day)&&!holidays.includes(day)&&f.now>=at(ready(day)))return day}}
  const figures=()=>newest(day=>late[day]??day+' 16:05')
  const make=()=>{
    const screens=createScreens({directory:dir,clock:()=>f.now,watched:async()=>[],screen:async()=>{
      f.asked.push(isoDay(f.now))
      await f.during?.()
      const code=f.fail?.shift()
      if(code)throw Object.assign(Error(code),{code})
      const day=figures(), rows=lists[day]??[A,B]
      return screenResult({trade_date:day.replaceAll('-',''),stocks:5000,in_scope:5000,total:total??rows.length,columns:[{key:'total_mv',label:'总市值',unit:'亿元',...(f.asOf?{as_of:f.asOf}:{})}],
        steps:[{met:9,left:rows.length,unknown:0}],items:rows.map(code=>[code,names[code],'机械','主板',60])})
    }})
    const auto=createScreenAuto({directory:dir,screens,clock:()=>f.now,wait:async ms=>{f.waits.push(ms)},settled:()=>{f.settled.push(isoDay(f.now));if(f.broken)throw Error('broken')},
      figures:async()=>{if(f.down)throw Object.assign(Error(f.down),{code:f.down});return figures()},
      lastSession:async()=>newest(day=>f.nowhere?.[day]??day+' 16:01'),traded:async()=>{const day=isoDay(f.now);return !weekend(day)&&!holidays.includes(day)}})
    return {screens,auto}
  }
  Object.assign(f,make())
  f.restart=()=>Object.assign(f,make())
  f.rule=async(name,auto={time:'close'})=>{
    const {saved:id}=await f.screens.save({name,rule})
    await f.screens.change({action:'screen_auto',id,auto})
    return id
  }
  f.at=async text=>{f.now=at(text);await f.auto.tick()}
  // Every minute of an evening, as the timer has it.
  f.evening=async(day,from='16:00',to='23:59')=>{for(f.now=at(day+' '+from);f.now<=at(day+' '+to);f.now+=60_000)await f.auto.tick();f.now-=60_000}
  f.view=async()=>(await f.auto.view()).auto
  f.news=async()=>((await f.view()).news?.rules??[]).map(row=>[row.name,row.session.slice(5),row.total,row.entered,row.left].join(' '))
  return f
}

test('a rule is due at its time on weekdays, and a time of the morning is of the session before',()=>{
  for(const [time,now,slot,session] of [['close','2026-03-03 16:14','2026-03-02 16:15','2026-03-02'],['close','2026-03-03 16:15','2026-03-03 16:15','2026-03-03'],
    ['21:00','2026-03-08 22:00','2026-03-06 21:00','2026-03-06'],['08:30','2026-03-09 08:30','2026-03-09 08:30','2026-03-06'],['08:30','2026-03-08 12:00','2026-03-06 08:30','2026-03-05']])
    assert.deepEqual(dueAt(time,at(now)),{slot:at(slot),session},time+' '+now)
})

test('each rule runs once a day at its own time, and tells what came and went',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00',lists:{'2026-03-02':[A,B],'2026-03-03':[B,C]}})
  await f.rule('收盘');await f.rule('晚上',{time:'21:00'});await f.rule('早上',{time:'08:30'})
  f.asked.length=0
  await f.evening('2026-03-02','17:00')
  // Turned on after the close: that rule begins tomorrow. The evening one is told of the first time, with nothing to compare.
  assert.deepEqual([await f.news(),f.asked.length],[['晚上 03-02 2  '],1])
  await f.evening('2026-03-03','07:00')
  assert.deepEqual(await f.news(),['早上 03-02 2  ','收盘 03-03 2 1 1','晚上 03-03 2 1 1'])
  assert.equal(f.asked.length,4)
  const {runs,news}=await f.view()
  assert.deepEqual(runs.map(run=>[run.session,run.total,run.late]),[['2026-03-03',2,undefined],['2026-03-03',2,undefined],['2026-03-02',2,undefined]])
  // What the rule holds is what pressing the button gives.
  const [item]=(await f.screens.view()).screens.items, again=(await f.screens.change({action:'screen_rerun',id:item.id})).screens.items[0]
  assert.deepEqual([again.result,again.change],[item.result,item.change])
  await f.auto.change({action:'screen_auto_seen',at:news.at})
  assert.equal((await f.view()).news,undefined)
  f.restart()
  await f.evening('2026-03-03','23:00')
  assert.equal((await f.view()).news,undefined)
})

test('a list that did not change is told only when its owner wants to hear every day',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00'})
  await f.rule('安静');await f.rule('每天',{time:'close',daily:true})
  await f.evening('2026-03-03')
  assert.deepEqual(await f.news(),['每天 03-03 2 0 0'])
  assert.deepEqual((await f.view()).runs.map(run=>run.total),[2,2])
})

test('rules due together are one piece of news, and a list too long to compare is told by its number alone',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00',total:300})
  await f.rule('甲');await f.rule('乙')
  await f.at('2026-03-03 16:15')
  const {rules}=(await f.view()).news
  assert.deepEqual([new Set(rules.map(row=>row.at)).size,rules.map(row=>[row.total,row.cut,row.entered])],[1,[[300,true,undefined],[300,true,undefined]]])
})

test('figures that are late are waited for, and a day they never come is said to be without them',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00',late:{'2026-03-03':'2026-03-03 17:40','2026-03-04':'2026-03-09 12:00'},lists:{'2026-03-03':[C]}})
  await f.rule('甲')
  const before=f.asked.length
  await f.evening('2026-03-03','16:15','17:39')
  assert.deepEqual([await f.news(),f.asked.length],[[],before])
  await f.evening('2026-03-03','17:40')
  assert.deepEqual([await f.news(),(await f.view()).runs[0].late],[['甲 03-03 1 1 2'],undefined])
  await f.evening('2026-03-04')
  const [run]=(await f.view()).runs
  assert.deepEqual([run.code,run.session,f.asked.length],['SCREEN_NO_CLOSE',undefined,before+1])
  assert.ok(retryMinutes.reduce((a,b)=>a+b)<7.5*60)
})

test('a session whose figures are late everywhere is waited for the next morning and past midnight, not taken for a holiday',async t=>{
  const came='2026-03-04 07:55', f=await fixture(t,{on:'2026-03-02 17:00',late:{'2026-03-03':came},lists:{'2026-03-03':[C]}})
  f.nowhere={'2026-03-03':came}
  await f.rule('早上',{time:'07:30'})
  await f.evening('2026-03-03','07:00')
  assert.deepEqual(await f.news(),['早上 03-02 2  '])
  await f.evening('2026-03-04','07:00','07:54')
  assert.deepEqual(await f.news(),['早上 03-02 2  '])
  await f.evening('2026-03-04','07:55','09:00')
  assert.deepEqual([await f.news(),(await f.view()).runs[0].late],[['早上 03-03 1 1 2'],undefined])
  // Seen trading in the evening, it is known for a session after midnight too.
  const never='2026-03-09 12:00', g=await fixture(t,{on:'2026-03-02 17:00',late:{'2026-03-03':never}})
  g.nowhere={'2026-03-03':never}
  await g.rule('夜里',{time:'22:00'});await g.rule('早上',{time:'07:30'})
  await g.evening('2026-03-02','17:00');await g.evening('2026-03-03','07:00')
  await g.evening('2026-03-04','00:00','12:30')
  assert.deepEqual((await g.view()).runs.map(run=>[run.code,run.session]),[['SCREEN_NO_CLOSE',undefined],['SCREEN_NO_FIGURES','2026-03-03']])
})

test('the older session missed is told at once, and the newest is still waited for',async t=>{
  const came='2026-03-05 10:15', f=await fixture(t,{on:'2026-03-02 17:00',late:{'2026-03-04':came},lists:{'2026-03-03':[C],'2026-03-04':[A,C]}})
  f.nowhere={'2026-03-04':came}
  await f.rule('甲')
  await f.at('2026-03-05 10:00')
  assert.deepEqual([await f.news(),(await f.view()).runs[0].late],[['甲 03-03 1 1 2'],true])
  await f.evening('2026-03-05','10:01','10:30')
  assert.deepEqual(await f.news(),['甲 03-04 2 1 0'])
})

test('news that rests on figures of an earlier day says which',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00',lists:{'2026-03-03':[C]}})
  await f.rule('甲')
  f.asOf='20260302'
  await f.at('2026-03-03 16:15')
  assert.equal((await f.view()).news.rules[0].older,'总市值截至 03-02')
  f.asOf='20260304'
  await f.at('2026-03-04 16:15')
  assert.equal((await f.view()).news.rules[0].older,undefined)
})

test('on a holiday nothing is run and nothing said, whatever the time chosen',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00',holidays:['2026-03-03'],lists:{'2026-03-04':[C]}})
  await f.rule('收盘',{time:'close',daily:true});await f.rule('早上',{time:'08:30',daily:true})
  const before=f.asked.length
  await f.evening('2026-03-03','07:00')
  assert.deepEqual([await f.news(),f.asked.length],[['早上 03-02 2  '],before+1])
  await f.evening('2026-03-04','07:00','12:00')
  assert.equal(f.asked.length,before+1)
  assert.equal((await f.view()).runs.some(run=>run.code),false)
  await f.evening('2026-03-04')
  assert.deepEqual(await f.news(),['早上 03-02 2  ','收盘 03-04 1 1 2'])
})

test('missed while DSH was closed, only the newest session is caught up with, and it is said to be',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00',lists:{'2026-03-05':[C]}})
  await f.rule('甲')
  f.restart()
  await f.at('2026-03-06 10:00')
  assert.deepEqual([await f.news(),(await f.view()).news.rules[0].late,(await f.view()).runs[0].late],[['甲 03-05 1 1 2'],true,true])
  // The session after was a holiday: the one before it is caught up with all the same, and once.
  const g=await fixture(t,{on:'2026-03-02 17:00',holidays:['2026-03-04'],lists:{'2026-03-03':[C]}})
  await g.rule('乙')
  await g.at('2026-03-05 10:00')
  await g.at('2026-03-05 11:00')
  assert.deepEqual([await g.news(),(await g.view()).runs[0].late],[['乙 03-03 1 1 2'],true])
  // Turned on after that close, there is nothing to catch up with.
  const h=await fixture(t,{on:'2026-03-03 17:00',holidays:['2026-03-04']})
  await h.rule('丙')
  const before=h.asked.length
  await h.at('2026-03-05 10:00')
  assert.equal(h.asked.length,before)
})

test('a service out of reach is asked again, one that refuses is not, and its limit is waited out',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00',lists:{'2026-03-03':[C]}})
  await f.rule('甲');await f.rule('乙')
  f.down='CLOUD_UNAVAILABLE'
  await f.at('2026-03-03 16:15')
  f.down=undefined
  await f.at('2026-03-03 16:20')
  assert.deepEqual(await f.news(),[])
  f.fail=['CLOUD_RATE_LIMITED','','CLOUD_UNAVAILABLE']
  await f.at('2026-03-03 16:25')
  assert.deepEqual([await f.news(),f.waits.length],[['甲 03-03 1 1 2'],1])
  await f.at('2026-03-03 16:35')
  assert.equal((await f.news()).length,2)
  f.down='CLOUD_AUTH_FAILED'
  await f.at('2026-03-04 16:15')
  assert.deepEqual((await f.view()).runs.map(run=>run.code),['CLOUD_AUTH_FAILED','CLOUD_AUTH_FAILED'])
})

test('a rule turned off, removed or changed while it ran tells nothing, and one renamed is told by its new name',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00',lists:{'2026-03-03':[C]}})
  const id=await f.rule('甲')
  f.during=()=>f.screens.change({action:'screen_auto',id,auto:null})
  await f.at('2026-03-03 16:15')
  f.during=undefined
  assert.deepEqual([await f.news(),(await f.view()).runs],[[],[]])
  const other=await f.rule('乙')
  await f.at('2026-03-04 16:15')
  await f.screens.change({action:'screen_rename',id:other,name:'新名'})
  assert.deepEqual((await f.news()).map(row=>row.split(' ')[0]),['新名'])
  await f.screens.change({action:'screen_remove',id:other})
  assert.deepEqual(await f.news(),[])
})

test('a refusal that waiting does not mend stops at once under its own name, and a limit met to the last try is told as the limit',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00'})
  await f.rule('甲')
  const before=f.asked.length, codes=async()=>(await f.view()).runs.map(run=>run.code)
  f.fail=['CLOUD_PLAN_REQUIRED']
  await f.evening('2026-03-03')
  assert.deepEqual([await codes(),f.asked.length,await f.news()],[['CLOUD_PLAN_REQUIRED'],before+1,[]])
  f.down='CLOUD_PLAN_REQUIRED'
  await f.evening('2026-03-04','16:00','16:20')
  assert.deepEqual([await codes(),(await f.view()).runs[0].at,f.asked.length],[['CLOUD_PLAN_REQUIRED'],new Date(at('2026-03-04 16:15')).toISOString(),before+1])
  f.down=undefined
  f.fail=Array(40).fill('CLOUD_RATE_LIMITED')
  await f.evening('2026-03-05')
  assert.deepEqual([await codes(),f.asked.length],[['CLOUD_RATE_LIMITED'],before+1+2*(retryMinutes.length+1)])
  f.fail=undefined;f.down='CLOUD_RATE_LIMITED'
  await f.evening('2026-03-06')
  assert.deepEqual(await codes(),['CLOUD_RATE_LIMITED'])
})

test('a rule whose conditions were changed loses its news, and one renamed or given a plan keeps it',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00',lists:{'2026-03-03':[C]}})
  const id=await f.rule('甲')
  await f.at('2026-03-03 16:15')
  f.now=at('2026-03-03 16:30')
  await f.screens.change({action:'screen_rename',id,name:'新名'})
  await f.screens.change({action:'screen_plan',id,plan:{why:'小的'}})
  await f.screens.change({action:'screen_auto',id,auto:{time:'close',daily:true}})
  assert.deepEqual(await f.news(),['新名 03-03 1 1 2'])
  await f.screens.change({action:'screen_save',id,rule:{scope:{},where:[{field:'total_mv',max:100}]}})
  assert.deepEqual([await f.news(),(await f.view()).news],[[],undefined])
  // Put away or not, what comes next is told.
  await f.auto.change({action:'screen_auto_seen',at:new Date(f.now).toISOString()})
  await f.at('2026-03-04 16:15')
  assert.deepEqual(await f.news(),['新名 03-04 2 2 1'])
})

test('another time of the day does not tell again of a session already told',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00',lists:{'2026-03-03':[C],'2026-03-04':[A,C]}})
  const id=await f.rule('甲')
  await f.at('2026-03-03 16:15')
  await f.auto.change({action:'screen_auto_seen',at:(await f.view()).news.at})
  const before=f.asked.length
  f.now=at('2026-03-03 17:00')
  await f.screens.change({action:'screen_auto',id,auto:{time:'18:00'}})
  await f.evening('2026-03-03','17:00')
  assert.deepEqual([await f.news(),f.asked.length],[[],before])
  await f.evening('2026-03-04','16:00','17:59')
  assert.deepEqual([await f.news(),f.asked.length],[[],before])
  await f.at('2026-03-04 18:00')
  assert.deepEqual(await f.news(),['甲 03-04 2 1 0'])
})

test('two broken files cost no rule, and a state that cannot be kept runs nothing',async t=>{
  const f=await fixture(t,{on:'2026-03-02 17:00',lists:{'2026-03-03':[C]}})
  await f.rule('甲')
  await writeFile(join(f.dir,'screen-auto-run.json'),'{"rules":{"x":7},"news":[{"id":1}]')
  await writeFile(join(f.dir,'screen-auto-seen.json'),'')
  await f.at('2026-03-03 16:15')
  assert.deepEqual(await f.news(),['甲 03-03 1 1 2'])
  assert.equal(JSON.parse(await readFile(join(f.dir,'screens.json'),'utf8')).items.length,1)
  // A directory that takes no file: not so for root, nor on Windows.
  if(process.platform!=='win32'&&process.getuid?.()!==0){
    const before=f.asked.length
    await chmod(f.dir,0o500)
    await f.evening('2026-03-04','16:15','16:20')
    await chmod(f.dir,0o700)
    assert.deepEqual([f.asked.length,await f.news()],[before,['甲 03-03 1 1 2']])
  }
  for(const bad of [{action:'screen_auto_seen'},{action:'screen_auto_seen',at:'x'},{action:'other',at:'2026-03-03'},null])assert.equal((await f.auto.change(bad)).code,'INVALID_INPUT')
  assert.equal((await createScreenAuto({screens:f.screens}).view()).code,'DATA_NOT_CONFIGURED')
})

test('what hangs on a rule\'s list is told when the rule has run for a session, and only then',async t=>{
  const f=await fixture(t,{on:'2026-03-02 09:00'})
  await f.rule('小市值')
  // Not due, then due with no figures yet: nothing has run.
  await f.at('2026-03-02 12:00')
  f.fail=['CLOUD_UNAVAILABLE']
  await f.at('2026-03-02 16:15')
  assert.deepEqual(f.settled,[])
  await f.at('2026-03-02 16:25')
  assert.deepEqual(f.settled,['2026-03-02'])
  // Once a session, and a listener that throws costs the run nothing.
  await f.at('2026-03-02 18:00')
  f.broken=true
  await f.at('2026-03-03 16:15')
  assert.deepEqual([f.settled,(await f.view()).runs[0].session],[['2026-03-02','2026-03-03'],'2026-03-03'])
})
