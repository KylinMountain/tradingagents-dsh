import assert from 'node:assert/strict'
import test from 'node:test'
import {createDataClient,DataRefusal,licenseText,parseBriefs,modelName,effortName,parseDataView,parseSponsors} from '../../src/ui/data-api.ts'
const state={ok:true,configured:true,sourceConfigured:true,bars:{configured:true,source:'TradingAgents-AShare Cloud'},
  latest:{symbol:'600000.SH',path:'/discarded',secret:'discarded'},snapshots:[],lastAttempt:null}
const json=(value:unknown)=>new Response(JSON.stringify(value))
test('reads a real-shaped data summary without exposing local paths or credentials',()=>{
  const result=parseDataView(state)
  assert.deepEqual(Object.keys(result),['configured','analysts','cloud'])
  assert.ok(!JSON.stringify(result).includes('discarded'))
  assert.throws(()=>parseDataView({...state,configured:'yes'}),/无法核实/)
})
test('an action is sent as it is, and the view it answers with is read',async()=>{
  const requests:unknown[]=[]
  const client=createDataClient(async(url,options)=>{
    assert.equal(url,'/api/tradingagents/data');assert.equal(options?.credentials,'same-origin')
    requests.push(options?.body?JSON.parse(String(options.body)):undefined)
    return json({...state,analysts:{mode:'quick'}})
  })
  await client.read()
  assert.equal((await client.act({action:'mode',mode:'quick'})).analysts.mode,'quick')
  assert.deepEqual(requests,[undefined,{action:'mode',mode:'quick'}])
})

test('the choice of model is read as the Host gives it, and an older Host that has none offers none',()=>{
  assert.equal(parseDataView(state).model,undefined)
  const raw={current:{provider:'near',model:'small'},chosen:{provider:'far',model:'gone',key:'discarded'},missing:true,unread:true,
    providers:[{id:'near',name:'Near',models:[{id:'small',name:'Small',path:'/discarded'},{name:'no id'}]},null],efforts:['off','low',3],effort:'max',seats:{desk_analyst:'off',reviewer:'max',trader:1}}
  const model=parseDataView({...state,model:raw}).model!
  assert.deepEqual(model,{current:{provider:'near',model:'small'},chosen:{provider:'far',model:'gone'},missing:true,unread:true,
    providers:[{id:'near',name:'Near',models:[{id:'small',name:'Small'}]}],efforts:['off','low'],effort:'auto',seats:{desk_analyst:'off'}})
  assert.deepEqual([modelName(model,model.current),modelName(model,model.chosen),modelName(model,null)],['Small','gone',''])
  assert.deepEqual(['auto','off','xhigh','constructor'].map(effortName),['自动','关闭','很高','constructor'])
})

test('plain HTTP and typed owner refusals are distinct from temporary unavailability',async()=>{
  for(const reply of [new Response('Unauthorized',{status:401}),new Response('Forbidden',{status:403}),json({ok:false,code:'OWNER_REQUIRED'})]){
    await assert.rejects(createDataClient(async()=>reply).read(),(reason:unknown)=>reason instanceof DataRefusal&&reason.denied)
  }
  await assert.rejects(createDataClient(async()=>json({ok:false,code:'DATA_UNAVAILABLE'})).read(),(reason:unknown)=>reason instanceof DataRefusal&&!reason.denied)
  await assert.rejects(createDataClient(async()=>json({ok:false,code:'CLOUD_CODE_INVALID'})).act({action:'login',email:'me@example.com',code:'000000'}),/验证码不对/)
})

test('the choices for the next study are read with their defaults',async()=>{
  const {parseAnalysts}=await import('../../src/ui/data-api.ts')
  assert.deepEqual(parseAnalysts(null),{rounds:1,mode:'standard',modes:['quick','standard','full'],horizons:['short','long']})
  // A Host that still lists analyst seats is read without them.
  assert.deepEqual(parseAnalysts({selected:['news_analyst'],all:['news_analyst','market_analyst'],saved:true,rounds:2}),
    {rounds:2,mode:'standard',modes:['quick','standard','full'],horizons:['short','long']})
  // The horizons of the next study, short first; a Host that names none it knows looks at both.
  assert.deepEqual([['long'],['long','short'],['week'],[],'short'].map(horizons=>parseAnalysts({horizons}).horizons),
    [['long'],['short','long'],['short','long'],['short','long'],['short','long']])
  const {horizonInfo}=await import('../../src/ui/data-api.ts')
  assert.deepEqual(Object.keys(horizonInfo),(await import('../../src/research/horizon.mts')).ownerHorizonIds)
  // The session under way is never a setting, even if a Host were to report it.
  assert.deepEqual(parseAnalysts({horizons:['intraday','short']}).horizons,['short'])
  // The modes the Host offers; one that says nothing offers all three.
  assert.deepEqual(parseAnalysts({modes:['standard','quick','deep']}).modes,['quick','standard'])
  assert.deepEqual(parseAnalysts({modes:'full'}).modes,['quick','standard','full'])
  // quick and full are kept; anything else, or a Host from before modes, reads as standard
  assert.deepEqual(['quick','full','standard','deep',undefined].map(mode=>parseAnalysts({mode}).mode),
    ['quick','full','standard','standard','standard'])
})

test('what is wrong with the data service reads as one plain line, and nothing is said when it works',async()=>{
  const {parseCloud,cloudText,quotaLeft}=await import('../../src/ui/data-api.ts')
  assert.deepEqual(parseCloud(undefined),{enabled:false,keyed:false,state:'off'})
  assert.equal(cloudText(parseCloud(undefined)),'')
  const ok=parseCloud({enabled:true,keyed:false,state:'ok',limit:5,remaining:3,at:'2026-03-09T08:00:00Z'})
  assert.equal(cloudText(ok),'')
  assert.deepEqual(quotaLeft(ok),{limit:5,left:3})
  const spent=parseCloud({enabled:true,state:'error',code:'CLOUD_QUOTA_EXHAUSTED',resetAt:'2026-03-09T16:00:00Z'})
  assert.equal(cloudText(spent),'今天的免费额度用完了，2026/3/10 00:00:00 恢复。')
  assert.deepEqual(quotaLeft({...spent,limit:5}),{limit:5,left:0},'a spent quota has nothing left, whatever was last read')
  assert.equal(quotaLeft(parseCloud({enabled:true,state:'unused'})),null)
  assert.match(cloudText(parseCloud({enabled:true,state:'error',code:'CLOUD_NOT_CONFIGURED'})),/还没开通/)
  assert.match(cloudText(parseCloud({enabled:true,keyed:true,state:'error',code:'CLOUD_AUTH_FAILED',ownKey:true})),/登录已失效/)
  assert.equal(parseCloud({enabled:true,state:'error',code:'rm -rf'}).code,undefined)
})

test('plan, quota and the purchase page come from the service; other pages are not opened',async()=>{
  const {parseCloud,planName,quotaLeft}=await import('../../src/ui/data-api.ts')
  const state=parseCloud({enabled:true,keyed:true,ownKey:true,email:'m****@example.com',state:'ok',account:{plan:'pro',limit:200,remaining:180,expiresAt:'2027-03-09T00:00:00Z'},
    upgradeUrl:'https://data.example.com/upgrade?device=d1'})
  assert.deepEqual([planName(state.account?.plan),state.email,quotaLeft(state)],['专业版','m****@example.com',{limit:200,left:180}])
  assert.equal(state.upgradeUrl,'https://data.example.com/upgrade?device=d1')
  assert.equal(parseCloud({enabled:true,email:'<b>@x'}).email,undefined)
})

test('the free period hides buying; max and promo plans have names; an early-user discount is read',async()=>{
  const {parseCloud,canBuy,planName}=await import('../../src/ui/data-api.ts')
  assert.equal(planName('max'),'旗舰版');assert.equal(planName('promo'),'限时免费');assert.equal(planName('x1','季卡'),'季卡')
  const promo=parseCloud({enabled:true,state:'ok',upgradeUrl:'https://data.example.com/upgrade?device=d1',
    account:{plan:'promo',planName:'限时免费',limit:50,remaining:49,promo:true,purchasable:false,earlyUser:true,discountPercent:30}})
  assert.equal(canBuy(promo),false)
  assert.equal(promo.account?.discountPercent,30)
  const paid=parseCloud({enabled:true,state:'ok',upgradeUrl:'https://data.example.com/upgrade?device=d1',account:{plan:'max',planName:'旗舰版',purchasable:true}})
  assert.equal(canBuy(paid),true)
  // Not told yet, as before the first read or when the service cannot be reached.
  assert.equal(canBuy({...paid,account:undefined}),false)
  // An expired key reads no account; the purchase page's own word is enough, and comes first.
  assert.equal(canBuy(parseCloud({enabled:true,ownKey:true,state:'error',code:'CLOUD_AUTH_FAILED',purchasable:true,upgradeUrl:paid.upgradeUrl})),true)
  assert.equal(canBuy({...paid,purchasable:false}),false)
  assert.equal(parseCloud({enabled:true,account:{discountPercent:150}}).account?.discountPercent,undefined)
  for(const bad of ['javascript:alert(1)','http://data.example.com/upgrade','https://u:p@data.example.com/upgrade','https://data.example.com/pay'])
    assert.equal(parseCloud({enabled:true,upgradeUrl:bad}).upgradeUrl,undefined)
})

test('the plan on sale is read whole or not at all',async()=>{
  const {parseCloud,yuan,period}=await import('../../src/ui/data-api.ts')
  const offer={free:{daily:5,computers:1},plan:{name:'专业版',cents:990,listCents:3990,days:30,daily:200,computers:3}}
  const read=(value:unknown)=>parseCloud({enabled:true,state:'ok',offer:value}).offer
  assert.deepEqual(read({...offer,more:1}),offer)
  for(const bad of [undefined,{},{free:offer.free},{...offer,free:{daily:0,computers:1}},{...offer,plan:{...offer.plan,cents:'9.9'}},{...offer,plan:{...offer.plan,name:'<>'}}])
    assert.equal(read(bad),undefined)
  assert.deepEqual([yuan(990),yuan(3990),yuan(10000),period(30),period(90)],['9.9','39.9','100','月','90 天'])
})

test('an early user is promised only the price the service would charge',async()=>{
  const {parseCloud,earlyPrice}=await import('../../src/ui/data-api.ts')
  const cloud=(cents:number,discountPercent?:number,earlyUser=true)=>parseCloud({enabled:true,account:{earlyUser,discountPercent},
    offer:{free:{daily:5,computers:1},plan:{name:'专业版',cents,listCents:3990,days:30,daily:200,computers:3}}})
  assert.equal(earlyPrice(cloud(990,20)),undefined,'the first period is cheaper already')
  assert.equal(earlyPrice(cloud(3990,20)),3192)
  assert.equal(earlyPrice(cloud(990,80)),798)
  assert.deepEqual([earlyPrice(cloud(3990)),earlyPrice(cloud(3990,20,false)),earlyPrice(parseCloud({enabled:true}))],[undefined,undefined,undefined])
})

test('how near a plan is to its end is counted in Shanghai days, and an ended plan says so',async()=>{
  const {expiry}=await import('../../src/ui/data-api.ts')
  const now=Date.parse('2026-12-20T10:00:00+08:00'), at=(value:string)=>expiry(value,now)?.text
  assert.equal(at('2026-12-20T18:00:00+08:00'),'今天到期')
  assert.equal(at('2026-12-21T00:30:00+08:00'),'还有 1 天')
  assert.equal(at('2026-12-27T23:00:00+08:00'),'还有 7 天')
  assert.equal(at('2026-12-28T00:00:00+08:00'),undefined)
  assert.deepEqual([at('2026-12-20T09:59:00+08:00'),at('2026-12-15T00:00:00+08:00')],['已到期','已到期'])
  assert.equal(expiry('2026-12-15T00:00:00+08:00',now)?.ended,true)
})

test('an email without a plan in force is not told it never bought one',()=>{
  assert.match(new DataRefusal('CLOUD_NO_PLAN').message,/还没有买过，或者已经到期/)
})

test('briefs from the host are read strictly',async()=>{
  assert.deepEqual(parseBriefs({briefs:[{slot:'2026-12-21 15:30',kind:'收盘晚报',title:'收盘晚报 · 12月21日',content:'· 一条'},{slot:'x',kind:'a',title:'b',content:'c'},7]}),
    [{slot:'2026-12-21 15:30',kind:'收盘晚报',title:'收盘晚报 · 12月21日',content:'· 一条'}])
  assert.deepEqual(parseBriefs(null),[])
  const client=createDataClient(async url=>{
    assert.equal(String(url),'/api/tradingagents/data?briefs=1')
    return new Response(JSON.stringify({ok:true,briefs:[{slot:'2026-12-21 21:30',kind:'夜间要闻',title:'夜间要闻',content:'· x'}]}),{status:200})
  })
  assert.equal((await client.briefs()).length,1)
  const refused=createDataClient(async()=>new Response(JSON.stringify({ok:false,code:'CLOUD_UNAVAILABLE'}),{status:503}))
  await assert.rejects(refused.briefs(),DataRefusal)
})

test('the settings page reads where a licence stands, and says it in plain words',()=>{
  const base={ok:true,configured:true,analysts:{},cloud:{enabled:false}}
  assert.equal(Object.hasOwn(parseDataView(base),'license'),false)
  assert.deepEqual(parseDataView({...base,license:{state:'granted',expiresAt:'2027-01-25T23:30:00+08:00',secret:'x'}}).license,{state:'granted',expiresAt:'2027-01-25T23:30:00+08:00'})
  assert.deepEqual(parseDataView({...base,license:{state:'refused',code:'LICENSE_IN_USE'}}).license,{state:'refused',code:'LICENSE_IN_USE'})
  // What is not a known state is no licence; a code or a date that is not one is dropped.
  for(const license of [null,'granted',{state:'none'},{state:'valid'}])assert.equal(parseDataView({...base,license}).license,undefined)
  assert.deepEqual(parseDataView({...base,license:{state:'refused',code:'<b>',expiresAt:'soon'}}).license,{state:'refused'})

  assert.deepEqual(licenseText({state:'granted'}),{ok:true,text:'已生效：研究会给出偏多、中性或偏空的方向性结论。'})
  // One that does not carry the stance says nothing of a direction.
  assert.deepEqual(parseDataView({...base,license:{state:'granted',stance:false,book:true}}).license,{state:'granted',stance:false})
  assert.deepEqual(licenseText({state:'granted',stance:false}),{ok:true,text:'已生效。'})
  assert.equal(licenseText({state:'granted',stance:false,expiresAt:'2027-01-25T23:30:00+08:00'}).text,'已生效，有效期至 2027-01-25。')
  // The end is the day in Beijing.
  assert.match(licenseText({state:'granted',expiresAt:'2027-01-25T23:30:00+08:00'}).text,/有效期至 2027-01-25。$/)
  assert.match(licenseText({state:'granted',expiresAt:'2027-01-25T17:00:00Z'}).text,/有效期至 2027-01-26。$/)
  // An end too far off to write as a date is not written, and nothing throws.
  for(const far of ['9999-12-31T23:59:59Z','+275760-09-13T00:00:00Z'])assert.deepEqual(licenseText({state:'granted',expiresAt:far}),licenseText({state:'granted'}))
  assert.deepEqual([licenseText({state:'refused',code:'LICENSE_IN_USE'}).ok,/另一台设备/.test(licenseText({state:'refused',code:'LICENSE_IN_USE'}).text)],[false,true])
  assert.match(licenseText({state:'refused',code:'LICENSE_EXPIRED'}).text,/已过期/)
  assert.match(licenseText({state:'refused',code:'LICENSE_INVALID'}).text,/无效或已被吊销/)
  assert.match(licenseText({state:'refused',code:'LICENSE_NOT_OFFERED'}).text,/还不支持/)
  assert.match(licenseText({state:'refused',code:'SOMETHING_NEW'}).text,/没有接受/)
  for(const state of ['unverified','unchecked'] as const)assert.match(licenseText({state}).text,/暂时无法向数据服务核实/)
})

test('those the project thanks are read strictly from the host, and a failure to read them is thrown for the caller to drop',async()=>{
  assert.deepEqual(parseSponsors({sponsors:[{kind:'money',name:'甲',day:'2026-12-01',github:'some-one',email:'a@example.com'},
    {kind:'token',name:'乙',day:'2026-12-20',provider:'某模型服务',github:'not an account'},{kind:'code',name:'己',day:'2026-11-20',github:'coder',avatar:'data:image/jpeg;base64,/9j/4AAQ'},{kind:'code',name:'庚',day:'2026-11-19',avatar:'javascript:alert(1)'},{kind:'gift',name:'丙',day:'2026-12-01'},{kind:'money',name:'丁',day:'x'},7]}),
    [{kind:'money',name:'甲',day:'2026-12-01',github:'some-one'},{kind:'token',name:'乙',day:'2026-12-20',provider:'某模型服务'},
      {kind:'code',name:'己',day:'2026-11-20',github:'coder',avatar:'data:image/jpeg;base64,/9j/4AAQ'},{kind:'code',name:'庚',day:'2026-11-19'}])
  assert.deepEqual(parseSponsors(null),[])
  const client=createDataClient(async url=>{
    assert.equal(String(url),'/api/tradingagents/data?sponsors=1')
    return new Response(JSON.stringify({ok:true,sponsors:[{kind:'money',name:'甲',day:'2026-12-01'}]}),{status:200})
  })
  assert.deepEqual(await client.sponsors(),[{kind:'money',name:'甲',day:'2026-12-01'}])
  for(const answer of [new Response(JSON.stringify({ok:false,code:'CLOUD_UNAVAILABLE'}),{status:503}),new Response('',{status:403})])
    await assert.rejects(createDataClient(async()=>answer).sponsors())
})

test('what is left is shown by the day and the month, and what ended says which',async()=>{
  const {parseCloud,cloudText,quotaLeft,spentDetail}=await import('../../src/ui/data-api.ts')
  const at='2027-01-01T00:00:00+08:00', tomorrow='2026-12-29T00:00:00+08:00'
  const account=(day:number,month:number,over={})=>({plan:'free',limit:2,remaining:Math.min(day,month),resetAt:month?tomorrow:at,period:month?'day':'month',scope:'device',signIn:true,signInLimits:{day:3,month:20},
    day:{limit:2,remaining:day,resetAt:tomorrow},month:{limit:5,remaining:month,resetAt:at},...over})
  const view=(raw:object)=>parseCloud({enabled:true,state:'ok',...raw})
  assert.deepEqual(quotaLeft(view({account:account(2,4)})),{limit:2,left:2,month:{limit:5,left:4,resetAt:at}})
  assert.equal(quotaLeft(view({account:account(2,1)}))!.left,1,'no more today than the month has')
  assert.equal(spentDetail(view({account:account(1,4)})),undefined)
  assert.deepEqual([spentDetail(view({account:account(2,0)}))!.period,spentDetail(view({account:account(0,3)}))!.period],['month','day'])
  // The refusal is newer than the account read before it.
  const refused=view({state:'error',code:'CLOUD_QUOTA_EXHAUSTED',period:'month',scope:'account',resetAt:at,signIn:false,planRaises:true,account:account(1,1)})
  assert.deepEqual(quotaLeft(refused),{limit:2,left:0,month:{limit:5,left:0,resetAt:at}})
  assert.equal(cloudText(refused),'这个月的研究额度用完了，1 月 1 日恢复。想继续用，可以加 QQ 群 895962111 找群主开通套餐。')
  assert.match(cloudText({...refused,purchasable:true,upgradeUrl:'https://data.example.com/upgrade'}),/恢复。开通套餐可以马上继续。$/)
  assert.match(cloudText(view({state:'error',code:'CLOUD_BLOCKED',scope:'device',resetAt:'2027-01-04T10:00:00+08:00'})),/^这台电脑的数据服务暂停了，1 月 4 日恢复。/)
})

test('one quiet line says which live prices were left out, and signing in only where it helps',async()=>{
  const {parseWatchlist,leftOutText}=await import('../../src/ui/watch-api.ts')
  const item=(close:unknown)=>parseWatchlist({watchlist:{max:30,items:[{symbol:'600519.SH',name:'贵州茅台',close}]}})!.items[0].close
  assert.deepEqual(item({date:'2026-12-25',close:1500.5}),{date:'2026-12-25',close:1500.5})
  assert.equal(item({date:'soon',close:1}),undefined)
  assert.equal(leftOutText({count:5,signIn:true}),'还有 5 只没有实时价，登录后可以看更多。')
  assert.equal(leftOutText({count:2,signIn:false}),'今天能看的实时价到上限了，还有 2 只没有实时价。')
})
