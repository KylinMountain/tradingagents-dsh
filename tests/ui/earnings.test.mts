import assert from 'node:assert/strict'
import test from 'node:test'
import {beijingToday,dueSoon,parseEarnings,planText,resultText} from '../../src/ui/earnings.ts'
import {parseWatchlist} from '../../src/ui/watch-api.ts'

const today='2026-12-29'
const plan=(on:string,period='2026-12-31',before?:string)=>({next:[{period,on,...(before?{before}:{})}]})
const stock=(symbol:string,name:string,earnings?:object)=>({symbol,name,earnings:parseEarnings(earnings)})

test('the strip names every report planned from today to 14 days on, by date',()=>{
  const due=dueSoon([stock('1','后一天',plan('2027-01-13')),stock('2','第十四天',plan('2027-01-12')),stock('3','昨天',plan('2026-12-28')),
    stock('4','今天',plan('2026-12-29')),stock('5','没有'),stock('6','同日两份',{next:[{period:'2027-03-31',on:'2027-01-05'},{period:'2026-12-31',on:'2027-01-05'},{period:'2027-06-30',on:'2027-01-06'}]})],today)
  assert.deepEqual(due.map(d=>[d.name,d.on,d.report]),[['今天','2026-12-29','年报'],['同日两份','2027-01-05','年报、一季报'],['同日两份','2027-01-06','半年报'],['第十四天','2027-01-12','年报']])
  assert.deepEqual(dueSoon([stock('1','很远',plan('2027-04-28')),stock('2','没有')],today),[])
  // The day is Beijing's, whatever the computer's.
  assert.equal(beijingToday(Date.parse('2026-12-28T16:30:00Z')),'2026-12-29')
})

test('a planned day is worded as a plan, with the day it was moved from',()=>{
  assert.equal(planText(parseEarnings(plan('2027-01-08','2026-12-31','2027-03-30')),today),'年报 预约 01-08 披露（原定 03-30）')
  assert.equal(planText(parseEarnings(plan('2027-08-20','2027-06-30')),today),'半年报 预约 08-20 披露')
  assert.equal(planText(parseEarnings(plan('2026-12-28')),today),null)
  assert.equal(planText(undefined,today),null)
  // Two reports on one day: the earlier date goes with the report that had it, whichever comes first.
  const two=(year?:string,quarter?:string)=>planText(parseEarnings({next:[{period:'2026-12-31',on:'2027-04-28',before:year},{period:'2027-03-31',on:'2027-04-28',before:quarter}]}),today)
  assert.equal(two(),'年报、一季报 预约 04-28 披露')
  assert.equal(two('2027-04-20'),'年报（原定 04-20）、一季报 预约 04-28 披露')
  assert.equal(two(undefined,'2027-04-25'),'年报、一季报（原定 04-25） 预约 04-28 披露')
  assert.equal(two('2027-04-20','2027-04-20'),'年报、一季报 预约 04-28 披露（原定 04-20）')
})

test('a forecast and a preliminary result are given in the company\'s words and figures',()=>{
  const said=(earnings:object)=>resultText(parseEarnings(earnings))
  const forecast={period:'2026-12-31',published:'2026-12-20',type:'预增',change:{min:30,max:50},profit:{min:6500000,max:7500000}}
  assert.equal(said({forecast}),'年报业绩预告 预增 30%~50% · 12-20 公告')
  assert.equal(said({forecast:{...forecast,revised:true,type:'预减',change:{min:-50.5,max:-30}}}),'年报业绩预告（修正） 预减 -50.5%~-30% · 12-20 公告')
  assert.equal(said({forecast:{...forecast,change:{min:40,max:40}}}),'年报业绩预告 预增 40% · 12-20 公告')
  assert.equal(said({forecast:{...forecast,type:'首亏',change:undefined,profit:{min:-12000,max:-9000}}}),'年报业绩预告 首亏 净利润 -1.20~-0.90 亿元 · 12-20 公告')
  assert.equal(said({forecast:{...forecast,type:'不确定',change:undefined,profit:undefined}}),'年报业绩预告 不确定 · 12-20 公告')
  const express={period:'2026-12-31',published:'2026-12-22',revenue:1.5e11,profit:4.6e10,profitYoY:-4.55}
  assert.equal(said({express}),'年报业绩快报 营业收入 1500.00 亿元 净利润 460.00 亿元 同比 -4.55% · 12-22 公告')
  // One line: the later of the two.
  assert.match(said({forecast,express})!,/^年报业绩快报/)
  assert.match(said({forecast:{...forecast,published:'2026-12-23'},express})!,/^年报业绩预告/)
  assert.equal(said({}),null)
})

test('the calendar is read from the list strictly, and a list without one has none',()=>{
  const item=(earnings?:unknown)=>parseWatchlist({watchlist:{items:[{symbol:'600519.SH',name:'贵州茅台',earnings}]}})!.items[0].earnings
  assert.equal(item(),undefined)
  assert.equal(item('x'),undefined)
  assert.deepEqual(item({}),{})
  assert.deepEqual(item({next:[{period:'2026',on:'2027-01-08'},{period:'2026-12-31',on:'2027-01-08',before:7}],forecast:{type:'预增'},express:[]}),{next:[{period:'2026-12-31',on:'2027-01-08'}]})
})
