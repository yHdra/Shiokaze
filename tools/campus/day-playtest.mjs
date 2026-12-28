// Offline, real task leases and company semantics. No external chat, provider or gateway.
import assert from 'node:assert/strict'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {createLife} from './life.mjs'
import {cup,data} from '../cup.mjs'
import {root} from '../trainers.mjs'
const engine=path.resolve(process.argv[2])
const load=f=>import(pathToFileURL(path.join(engine,'apps/kazusa/plugins/kazusa/src',f+'.ts')).href)
const {executeStartTask,executeDelayTask}=await load('taskman/taskman')
const {companyIn}=await load('messaging/company')
const {createSkillText,describeTool}=await load('skill-text')
const words=createSkillText({getCandidateRoots:()=>[path.join(root,'world/shiokaze/shared/skills'),path.join(engine,'apps/kazusa/shared/skills')]})
const [a,b,c]=data.characters.map(x=>x.id),coach='trainer_aki'
const tasks=new Map(),locations=new Map(),lines=[],ledger=[],events=[]
let state,at
const time=hhmm=>{at=Date.parse('2026-04-06T'+hhmm+':00Z')}
const store={lookup:async id=>tasks.get(id),register:async(id,x)=>tasks.set(id,x)}
const talk=(sender,chatId='bench')=>lines.push({timestamp:at,sender,chatId,senderName:sender})
const io={
 now:()=>({simTime:at,speed:1}),simulated:async id=>[a,b,c].includes(id),
 load:async()=>state,save:async s=>{state=structuredClone(s)},task:store.lookup,
 place:async id=>locations.get(id),text:(section,args)=>words('shiokaze-life#'+section,args),
 company:async(id,start,end)=>companyIn(id,lines.filter(l=>l.timestamp>=start&&l.timestamp<=end),
  room=>room==='dm'?{kind:'direct',members:[a,coach]}:{kind:'huddle',members:[b,coach]}),
 deliver:async n=>events.push(n)
}
const life=createLife(io,cup,data)
const ext=life.extension
const ctx=id=>({agentId:id,clock:{time:()=>at},minDuration:1,store,
 text:(k,args)=>words('kazusa-results#'+k,args),prepare:async t=>[await ext.prepare(t)],
 appendTaskLedgerEntry:async(msg,meta,fields)=>ledger.push([msg,meta,fields])})
const start=async(id,where,description,duration,waitFor)=>{
 locations.set(id,where)
 const r=await executeStartTask({type:'having fun',description,where,duration,...(waitFor?{waitFor}:{})},ctx(id))
 assert.ok(r.success)
 return r.aside
}
assert.deepEqual(ext.startTaskParametersFor(coach),{})
const tool=describeTool(words,{name:'start_task',parameters:{type:'object',properties:ext.startTaskParametersFor(a)}})
assert.match(tool.parameters.properties.waitFor.description,/никого не зовёт/)
time('07:30')
await start(c,'cafeteria','Завтрак с подругами',30)
time('12:15')
await start(a,'yard','Жду у скамейки',10,coach)
time('12:18')
talk(a,'dm') // The coach has not answered. Native companyIn still includes them.
assert.ok((await io.company(a,at,at))[0].byText)
time('12:20')
assert.ok((await executeDelayTask({minutesLeft:15,reason:'Есть время до звонка'},ctx(a))).success)
time('12:25')
await life.tick()
assert.equal(events.length,0)
time('12:35')
const aside=await start(a,'yard','Полистаю книгу',15)
assert.match(aside,/trainer_aki/)
assert.ok(!JSON.stringify(ledger).includes('trainer_aki'))
time('12:50')
assert.equal(await start(a,'yard','Уберу книгу',5),undefined)
time('15:00')
await start(b,'yard','Жду у клумбы',15,coach)
time('15:04')
talk(coach);talk(b)
time('15:15')
assert.equal(await start(b,'yard','Посмотрим фотографии',20),undefined)
time('17:00')
await start(c,'shop','Жду подругу',20,a)
time('17:05')
assert.equal(await start(c,'shop','Помогу с покупками',20),undefined)
assert.equal(events.length,0)
assert.ok(!tasks.has(coach))
assert.deepEqual(state.cup.entries,{})
assert.deepEqual(state.cup.players,{})
assert.deepEqual(state.waits,{})
console.log('Day OK · 3 characters, 1 player, 1 private aside, 0 extra wakes, 0 player actions generated')

// A private commitment and a project survive the night and restart.
const project='Уже есть набросок сада, осталось дорисовать дверь'
const promise='Обещала Дото показать страницу'
assert.match(tool.parameters.properties.project.description,/увлечением/)
assert.match(tool.parameters.properties.promise.description,/обещала/)
const next=async(id,extra={},type='having fun')=>{
 const result=await executeStartTask({type,where:'yard',description:'Читаю',duration:10,...extra},ctx(id))
 assert.ok(result.success)
 assert.ok(!JSON.stringify(result.payload).includes('Дото'))
 return result.aside
}
time('18:30')
await next(a,{project,promise})
assert.equal(state.intentions[a].project.text,project)
assert.ok(!JSON.stringify(ledger).includes('набросок'))
at+=14*3600000
Object.assign(ext,createLife(io,cup,data).extension)
assert.equal(await next(b),undefined)
assert.equal(await next(a,{},'sleeping'),undefined)
at+=20*60000
assert.ok((await next(a)).includes(promise))
at+=15*60000
assert.equal(await next(a,{promise:'-'}),undefined)
at+=5*3600000
assert.ok((await next(a)).includes(project))
at+=15*60000
assert.equal(await next(a,{project:'Сад готов, попробовать акварель'}),undefined)
at+=86400000
assert.match(await next(a),/акварель/)
at+=8*86400000
await life.tick()
assert.equal(state.intentions[a],undefined)
assert.equal(events.length,0)
console.log('1.4 OK · project, promise, sleep, privacy, restart, revision, expiry')
