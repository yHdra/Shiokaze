import test from 'node:test'
import assert from 'node:assert/strict'
import {cup,data} from './cup.mjs'
import {createLife} from './campus/life.mjs'
const [a,b,c,d]=data.characters.map(c=>c.id)
const min=60000, sunday=Date.parse('2026-04-12T10:00Z')
function game(){
 const tasks=new Map(), locations=new Map(), hears=[]
 let seq=0
 const f={now:sunday-6*86400000,speed:1,hears,tasks,locations}
 const host={
  load:async()=>f.state,save:async s=>{f.state=structuredClone(s)},
  now:()=>({simTime:f.now,speed:f.speed}),simulated:async id=>[a,b,c,d].includes(id),
  place:async id=>locations.get(id),task:async id=>tasks.get(id),
  deliver:async n=>{if(f.fail===n.id)throw Error('offline');hears.push(n)},
  publish:async facts=>{f.board=facts},company:async()=>f.company??[],
  text:(k,args)=>k+JSON.stringify(args??{})
 }
 f.reload=()=>{f.life=createLife(host,cup,data)}
 f.reload()
 f.start=async(id,where,extra={},duration=20)=>{
  const at=f.now
  const task={id:String(++seq),duration,endAt:new Date(at+duration*min).toISOString(),type:'working'}
  locations.set(id,where)
  const prepared=await f.life.extension.prepare({agentId:id,params:{where,...extra},kind:'started',at})
  const result=await prepared.commit(task)
  tasks.set(id,task)
  return result?.note
 }
 f.enter=id=>f.start(id,'hall',{meet:'enter'})
 return f
}
test('Кампус · общение и решения игрока не заменяются автодействиями',async()=>{
 const g=game()
 await g.start(a,'cafeteria')
 assert.equal(g.state,undefined)
 assert.deepEqual(g.life.extension.startTaskParametersFor('trainer_aki'),{})
 await g.enter('trainer_aki')
 assert.equal(g.state,undefined)
 await g.start(a,'track',{practice:'speed'})
 g.now+=10*min
 assert.match(await g.start(a,'track'),/interrupted/)
 g.now+=30*min
 await g.life.tick()
 assert.deepEqual(g.state.cup.players,{})
 assert.equal(g.hears.length,0)
})
test('Кампус · только полная тренировка в подходящем месте, один зачёт, пауза и повтор',async()=>{
 const g=game()
 assert.match(await g.start(a,'cafeteria',{practice:'power'}),/invalid/)
 assert.match(await g.start(a,'track',{practice:'power'},5),/invalid/)
 await g.start(a,'gym',{practice:'power'})
 g.company=[{id:'trainer_aki',inPerson:true,name:'Аки'}]
 g.now+=20*min
 g.speed=0
 await g.life.tick()
 assert.equal(g.hears.length,0)
 g.speed=1
 g.reload()
 await g.life.tick()
 assert.match(g.hears[0].message,/Аки/)
 assert.ok(g.state.cup.players[a].stats.power>data.characters[0].baseStats.power)
 assert.match(await g.start(a,'gym',{practice:'power'}),/limit/)
 await g.life.tick()
 assert.equal(g.hears.length,1)
})
test('Кампус · личная запись, закрытие в субботу, отмена и неявка',async()=>{
 const g=game()
 assert.match(await g.start(a,'track',{meet:'enter'}),/need-hall/)
 await Promise.all([g.enter(a),g.enter(b)])
 assert.equal(Object.keys(g.state.cup.entries).length,2)
 g.now=sunday-16*60*min
 assert.match(await g.enter(c),/closed/)
 await g.start(a,'cafeteria',{meet:'withdraw'})
 g.now=sunday
 g.locations.set(a,'racecourse')
 await g.life.tick()
 assert.equal(g.board[0].type,'race.cancelled')
 assert.deepEqual(g.board[0].rows,[])
 assert.equal(g.hears.length,0)
})
test('Кампус · свидетели, персональные результаты и повторная доставка после сбоя',async()=>{
 const g=game()
 await g.enter(a);await g.enter(b);await g.enter(d)
 g.now=sunday-35*min
 await g.life.tick();await g.life.tick()
 assert.equal(g.hears.length,3)
 for(const id of [a,b,c])g.locations.set(id,'racecourse')
 g.now=sunday;g.fail=b
 await g.life.tick()
 assert.equal(g.board[0].rows.length,2)
 assert.equal(g.state.notices.length,1)
 g.reload();g.fail=undefined
 await g.life.tick()
 const results=g.hears.filter(x=>x.uid.includes('result:'))
 assert.equal(results.length,3)
 assert.ok(!results.some(n=>n.id===d))
 assert.ok(!results.find(n=>n.id===c).message.includes('personal'))
 assert.match(results.find(n=>n.id===a).message,/personal/)
 assert.equal(g.board.length,1)
 assert.equal(g.state.notices.length,0)
 assert.ok(!JSON.stringify(g.board).includes('statsByRunner'))
})
test('Кампус · четыре этапа и новый цикл без потери прогресса',async()=>{
 const g=game()
 await g.start(a,'pool',{practice:'stamina'})
 g.now+=30*min
 await g.life.tick()
 for(let n=0;n<4;n++){
  await g.enter(a);await g.enter(b)
  if(n===3)assert.match(await g.enter(c),/not-qualified/)
  g.locations.set(a,'racecourse');g.locations.set(b,'racecourse')
  g.now=sunday+7*86400000*n
  await g.life.tick()
  g.now+=86400000
 }
 assert.equal(g.board[3].title,'Миля ветра')
 assert.equal(g.state.cup.history.length,0)
 assert.ok(g.state.cup.players[a].stats.stamina>data.characters[0].baseStats.stamina)
 assert.match(await g.enter(c),/yes/)
})
test('Кампус · перемотка не выдумывает явку на прошедший забег',async()=>{
 const g=game()
 await g.enter(a);await g.enter(b)
 g.now=sunday+2*86400000
 await g.life.tick()
 assert.equal(g.board,undefined)
 assert.equal(g.hears.length,0)
 assert.deepEqual(g.state.cup.entries,{})
})

test('Кампус · после сбоя напоминание не приходит снявшей заявку, спящей или опоздавшей',async()=>{
 for(const mode of ['withdraw','sleep','late','retry']){
  const g=game()
  await g.enter(a)
  g.now=sunday-40*min
  g.fail=a
  await g.life.tick()
  assert.equal(g.state.notices.length,1)
  g.fail=undefined
  if(mode==='withdraw')await g.start(a,'cafeteria',{meet:'withdraw'})
  if(mode==='sleep')g.tasks.get(a).type='sleeping'
  if(mode==='late')g.now=sunday-14*min
  g.reload()
  await g.life.tick()
  assert.equal(g.hears.length,mode==='retry'?1:0,mode)
  g.now=sunday-10*min
  await g.life.tick()
  assert.equal(g.state.notices.length,0)
 }
})
