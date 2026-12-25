import assert from 'node:assert/strict'
import test from 'node:test'
import {coverDay,dayName,editionOf,headline,markFigures,sectionLook,textBlocks} from '../../src/ui/digest.ts'

const marks=(text:string)=>markFigures(text).filter(piece=>piece.mark).map(piece=>piece.mark![0]+':'+piece.text)

test('a digest is set out by its own marks, in its own order',()=>{
  assert.deepEqual(textBlocks('开头\n\n一、要闻\n· 甲\n• 乙\n说明\n- 丙\n【结论】\n-0.77% 是数字'),[
    {parts:[{kind:'line',text:'开头'}]},
    {title:'要闻',parts:[{kind:'items',items:['甲','乙']},{kind:'line',text:'说明'},{kind:'items',items:['丙']}]},
    // A line that opens with a fall keeps its sign.
    {title:'结论',parts:[{kind:'line',text:'-0.77% 是数字'}]}])
  assert.deepEqual(textBlocks(' \n'),[])
})

test('an item opens with the clause that is its news, and no word is lost',()=>{
  const cases:[string,string][]=[
    ['中央经济工作会议提出完善资本市场稳市机制，为首次写入年度工作部署，中央汇金等国家队发挥稳市作用。','中央经济工作会议提出完善资本市场稳市机制'],
    // A clause that only sets the scene takes the next one with it.
    ['国家医保局明确除麻醉药品和第一类精神药品外，新上市药品实行市场调节价，由企业自主确定挂网首发价格。','国家医保局明确除麻醉药品和第一类精神药品外，新上市药品实行市场调节价'],
    ['截至12月22日收盘，沪指跌0.32%报3601.5点，两市成交1.32万亿元，较前一交易日缩量1100亿元。','截至12月22日收盘，沪指跌0.32%报3601.5点'],
    // A comma inside a title or brackets ends nothing.
    ['国务院印发《关于加快发展，促进转型的意见》并提出三项任务，要求各地在明年一季度前落实。','国务院印发《关于加快发展，促进转型的意见》并提出三项任务'],
  ]
  for(const [item,head] of cases){
    const said=headline(item)
    assert.equal(said.head,head)
    assert.equal(said.head+'，'+said.rest,item)
  }
  assert.deepEqual(headline('沪指收涨0.5%，深成指涨1.2%。'),{head:'沪指收涨0.5%，深成指涨1.2%',rest:''})
})

test('figures are set apart; only a stated rise or fall, or a sign, takes a colour',()=>{
  assert.deepEqual(marks('收3.88元、-0.77%，近5日+0.52%，主力-3067万元、净流出1.00亿元'),['f:3.88元','d:-0.77%','u:+0.52%','d:-3067万元','f:1.00亿元'])
  assert.deepEqual(marks('较上周上涨2.1%，沪指收跌0.32%报3601.5点，开盘跌停报0.41元/股'),['u:上涨2.1%','d:收跌0.32%','f:3601.5点','d:跌停','f:0.41元/股'])
  // The sign after an index's own number is the move's.
  assert.deepEqual(marks('沪深300-1.58%、中证1000+9.63%'),['d:-1.58%','u:+9.63%'])
  assert.deepEqual(marks('涨跌幅限制由10%调整为20%'),['f:10%','f:20%'])
  assert.deepEqual(marks('2026-12-24，12-16放量，2026年第3次，9点开盘，TTM在11.52–13.10'),[])
  for(const text of ['增幅5-8%，沪深300-1.58%。','没有数字'])assert.equal(markFigures(text).map(piece=>piece.text).join(''),text)
})

test('a digest wears the look of its hour and its sections',()=>{
  assert.deepEqual(['2026-12-22 08:30','2026-12-22 11:40','2026-12-22 15:30','2026-12-22 21:30'].map(editionOf),['dawn','noon','dusk','night'])
  assert.deepEqual(['要闻','公司与行业','宏观与市场','其他',undefined].map(title=>sectionLook(title).tint),['gold','rose','steel','plain','plain'])
  assert.deepEqual(['2027-01-01 08:30','2026-12-31 21:30','2026-12-30 21:30'].map(slot=>dayName(slot,'2027-01-01')),['今天','昨天','12月30日'])
  assert.equal(coverDay('2026-12-25'),'2026.12.25 / 周五')
})
