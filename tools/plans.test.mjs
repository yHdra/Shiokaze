import test from 'node:test'
import assert from 'node:assert/strict'
import {cup,data} from './cup.mjs'
import {createLife} from './campus/life.mjs'
const [a,b,c]=data.characters.map(c=>c.id)
const ref='06.04 15:00 yard',min=60000
function scene(){
 const f={now:Date.parse('2026-04-06T14:00Z'),heard:[],here:new Set(),busy:new Map(),speed:1}
 const io={
  load:async()=>f.state,save:async s=>{if(f.writeFails)throw Error("disk");f.state=structuredClone(s)},
  now:()=>({simTime:f.now,speed:f.speed}),simulated:async id=>[a,b,c].includes(id),
  title:id=>['yard','track'].includes(id)?id:undefined,minutes:()=>5,
  place:async id=>f.here.has(id)?'yard':'track',present:async id=>f.here.has(id),
  task:async id=>f.busy.get(id),text:k=>k,deliver:async n=>{
   if(f.down)throw Error('offline')
   f.heard.push(n)
  }
 }
 f.reset=()=>{f.life=createLife(io,cup,data)}
 f.reset()
 let seq=0
 f.say=(sender,to,text,extra={})=>f.life.message({sender,audience:[sender,to],chatId:'direct:test',
  params:{text},timestamp:f.now,sequence:++seq,...extra})
 f.plan=(i=a,j=b)=>f.state?.plans?.[[i,j].sort().join(':')]
 f.agree=async(i=a,j=b)=>{
  await f.say(i,j,'#встреча '+ref+' 30')
  await f.say(j,i,'#иду '+ref)
  assert.ok(f.plan(i,j).accepted)
 }
 return f
}
test('Планы · только личный диалог, реальная дата, известное место и явный ответ',async()=>{
 const f=scene(),offer='#встреча '+ref+' 30'
 for(const extra of [{audience:[a,b,c]},{chatId:'group:x'},{audience:[c,b]},{params:{text:offer,type:'system'}}]){
  await f.say(a,b,offer,extra)
 }
 for(const bad of ['31.04 15:00 yard 30','06.04 15:00 moon 30','06.04 15:00 yard 42','14.04 15:00 yard 15','06.04 13:30 yard 15']){
  await f.say(a,b,'#встреча '+bad)
 }
 assert.equal(f.plan(),undefined)
 await f.say(a,b,'Личное сообщение\n'+offer)
 assert.ok(f.plan())
 assert.ok(!JSON.stringify(f.state).includes('Личное сообщение'))
 for(const i of [a,c])await f.say(i,b,'#иду '+ref)
 for(const line of ['Договорились!','#иду '+ref+' 15','#иду 06.04 15:00 track'])await f.say(b,a,line)
 assert.ok(!f.plan().accepted)
 await f.say(b,a,'#иду '+ref+' 30')
 assert.ok(f.plan().accepted)
})
test('Планы · перенос требует ответа и защищён от повторной доставки',async()=>{
 const f=scene()
 await f.agree()
 await f.say(b,a,'#перенос 06.04 16:00 track 45')
 await f.say(a,b,'#иду '+ref)
 await f.say(b,a,'#иду 06.04 16:00 track')
 assert.ok(!f.plan().accepted)
 await f.say(a,b,'#нет 06.04 16:00 track')
 f.reset()
 await f.say(b,a,'#встреча '+ref+' 30',{sequence:1})
 assert.equal(f.plan(),undefined)
})
test('Планы · конфликт двух встреч, одно напоминание и отмена при недоступности очереди',async()=>{
 const f=scene()
 await f.agree()
 await f.agree(a,c)
 f.now+=20*min
 f.down=true
 await f.life.tick()
 assert.equal(f.state.notices.length,1)
 assert.equal(f.state.notices[0].message,'plan-conflict')
 await f.say(a,b,'#отмена '+ref)
 f.reset()
 f.down=false
 await f.life.tick()
 assert.deepEqual(f.heard,[])
 f.now+=32*min
 await f.life.tick()
 await f.life.tick()
 assert.deepEqual(f.heard.map(n=>n.id).sort(),[a,c].sort())
})
test('Планы · не будят, не перебивают дорогу и не догоняют устаревшей подсказкой',async()=>{
 const f=scene()
 await f.agree()
 f.busy.set(a,{type:'sleeping'})
 f.busy.set(b,{type:'traveling'})
 f.now+=52*min
 await f.life.tick()
 assert.deepEqual(f.heard,[])
 f.busy.clear()
 f.down=true
 await f.life.tick()
 assert.equal(f.state.notices.length,2)
 f.now+=12*min
 f.down=false
 await f.life.tick()
 assert.deepEqual(f.heard,[])
 assert.deepEqual(f.state.notices,[])
})
test('Планы · одно место, общий разговор и два голоса в пределах окна',async()=>{
 const f=scene()
 await f.agree()
 const room={chatId:'huddle:1'}
 f.now+=60*min
 f.here.add(a)
 await f.say(a,b,'Привет',room)
 f.here.add(b)
 await f.say(b,a,'Да',room)
 await f.say(a,b,'Привет',{chatId:'huddle:2'})
 await f.say(b,a,'Письмо')
 assert.ok(f.plan())
 f.now+=16*min
 await f.say(b,a,'Ты тут?',room)
 assert.ok(f.plan())
 await f.say(a,b,'Да',room)
 assert.equal(f.plan(),undefined)
 assert.deepEqual(Object.keys(f.state.planNotes).sort(),[a,b].sort())
 assert.deepEqual(f.state.board,[])
})
test('Планы · сохранение версии 1 и переход через Новый год',async()=>{
 const f=scene()
 f.now=Date.parse('2026-12-31T23:40Z')
 f.state={version:1,week:38,cup:cup.fresh(80),notices:[],board:[],pending:{},waits:{[a]:{who:c,task:'old'}}}
 const saved=structuredClone(f.state)
 await f.say(a,b,'#встреча 01.01 00:10 yard 15')
 assert.equal(f.plan().start,Date.parse('2027-01-01T00:10Z'))
 for(const k in saved)assert.deepEqual(f.state[k],saved[k])
})

function direct(){
 const f=scene(),sent=new Map()
 const bridge={
  acceptedSend:async(_,id)=>sent.get(id)?.params,
  send:async(sender,name,params)=>{
   if(f.reject)throw Error('refused')
   if(sent.has(params.requestId))return sent.get(params.requestId)
   const result={params,chatId:'direct:test',recipients:[b],message:{sequence:sent.size+1,timestamp:f.now,text:params.text}}
   sent.set(params.requestId,result)
   return result
  }
 }
 f.life.attach(bridge)
 f.post=(text,requestId='id-'+sent.size,extra={})=>bridge.send(a,a,{requestId,text,members:[b],...extra},undefined,undefined,true)
 f.sent=sent
 return f
}
test('Действие · сбой Messaging или хранилища не выдаётся за успех',async()=>{
 const f=direct(),offer='#встреча '+ref+' 30'
 f.reject=true
 await assert.rejects(f.post(offer),/refused/)
 assert.equal(f.plan(),undefined)
 f.reject=false
 f.writeFails=true
 await assert.rejects(f.post(offer,'same'),/запись плана/)
 f.writeFails=false
 await assert.rejects(f.post(offer,'same'),/недоступно/)
 assert.equal(f.plan(),undefined)
 assert.equal(f.sent.size,1)
})
test('Действие · две одновременные отправки дают только одну запись',async()=>{
 const f=direct(),offer='#встреча '+ref+' 30'
 const outcomes=await Promise.allSettled([f.post(offer,'one'),f.post(offer,'two')])
 assert.deepEqual(outcomes.map(x=>x.status),['fulfilled','rejected'])
 assert.equal(f.sent.size,1)
 assert.equal(f.plan().key,1)
 assert.equal((await f.post(offer,'one')).message.text,'📅 Приглашение · 06.04 15:00 · yard · 30 мин')
})
test('Действие · обычная реплика, цитата, Markdown и метка в группе без изменений',async()=>{
 const f=direct(),offer='#встреча '+ref+' 30'
 for(const line of ['Конечно, давай!', '> '+offer,'**Привет** #нет 2','📅 Согласие · 06.04 15:00 · yard']){
  assert.equal((await f.post(line)).message.text,line)
 }
 assert.equal((await f.post(offer,'group',{members:[b,c]})).message.text,offer)
 assert.equal(f.plan(),undefined)
})
