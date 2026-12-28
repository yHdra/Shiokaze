// Run against an isolated installation, never a live game. All writes are
// captured in memory or under the test's own temporary directory.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createRequire,registerHooks} from 'node:module'
import assert from 'node:assert/strict'
import {root} from '../trainers.mjs'
const engine=path.resolve(process.argv[2])
const plugin=path.join(engine,'apps/kazusa/plugins/kazusa')
const src=path.join(plugin,'src')
const local=pathToFileURL(src+path.sep).href
const ts=createRequire(path.join(engine,'package.json'))('typescript')
registerHooks({load(url,ctx,next){
 if(!url.startsWith(local)||!url.endsWith('.ts'))return next(url,ctx)
 const source=ts.transpileModule(fs.readFileSync(fileURLToPath(url),'utf8'),{
  fileName:fileURLToPath(url),compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext}
 }).outputText
 return {format:'module',source,shortCircuit:true}
}})
const load=f=>import(local+f+'.ts')
const {pluginSkillText,describeTool}=await load('skill-text')
const {Messaging}=await load('messaging/messaging')
const {mirroredStore}=await load('messaging/message-store.fake')
const {createStage}=await load('stage/stage')
const {executeStartTask}=await load('taskman/taskman')
const {STIMULUS}=await load('perception/types')
const {loadWorld}=await load('location/world')
const {positionAt,planTransition}=await load('location/location')
const {campusStage,campusExtensions}=await load('shiokaze')
const {routeBetween}=await load('location/map')
const original=process.cwd()
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'shiokaze-plans-'))
const [a,b,c,d,trainer]=['special_week','silence_suzuka','oguri_cap','tamamo_cross','trainer_aki']
const cast=[a,b,c,d,trainer]
const places=new Map(),history=[],perceived=[],jobs=[],warnings=[],inbox=[]
let world,at,service,handle,active,seq=0,messaging,extension,requests=0,speed=1
const minute=60000
function time(stamp){at=Date.parse('2026-04-'+stamp.replace(' ','T')+':00Z');assert.ok(Number.isFinite(at))}
time('06 07:00')
const clock={init:async()=>{},time:()=>at,now:()=>({simTime:at,speed,formatted:new Date(at).toISOString()})}
function store(){
 const m=new Map()
 return {lookup:async k=>structuredClone(m.get(k)),register:async(k,v)=>m.set(k,structuredClone(v)),
  entries:async()=>[...m].map(([key,value])=>({key,value:structuredClone(value),createdAt:at})),delete:async k=>m.delete(k)}
}
const tasks=store(),retained=store(),get=()=>retained.lookup('campus')
const api={rootDir:plugin,runtime:{state:{openKeyedStore:()=>retained}},
 lifecycle:{runInBackgroundContext:fn=>{const job=fn();jobs.push(job);return job}},
 logger:{warn:w=>warnings.push(w)},registerService:s=>{service=s}}
const base=createStage(store(),{defaultOnstage:false,cast})
const setPlace=(id,placeId)=>places.set(id,{placeId,since:at})
function standing(id){
 const pos=positionAt(places.get(id),at)
 if(pos.kind==='at')return {placeId:pos.placeId,title:pos.placeId}
}
const settle=async()=>{while(jobs.length)await Promise.all(jobs.splice(0));await new Promise(r=>setImmediate(r))}
const tag=(i,j)=>[i,j].sort().join(':')
const plan=async(i,j)=>(await get())?.plans?.[tag(i,j)]
const start=async(id,type,duration,extra={})=>{
 const result=await executeStartTask({type,duration,description:'Обычное занятие',where:standing(id)?.placeId,...extra},{
  clock,agentId:id,store:tasks,minDuration:1,text:k=>k,prepare:async t=>{
   const move=await planTransition(world.map,places.get(id),t,t.params.where,['traveling'])
   return [await extension.prepare(t),{commit:async()=>{if(move.record)places.set(id,move.record)}}]
  },appendTaskLedgerEntry:async()=>{}
 })
 assert.equal(result.success,true)
 return result
}
async function send(id,to,text,opts={}){
 const params={text,requestId:opts.requestId??'input-'+(++seq),...(opts.room?{sessionKey:opts.room}:{members:[to],...(opts.aloud?{aloud:true}:{})})}
 requests++
 const result=opts.brain
  ?await messaging.speak(id,id,{sessionKey:'chat:direct:'+to,requestId:params.requestId,messages:[text]},undefined,undefined,true)
  :await messaging.send(id,id,params,undefined,undefined,opts.player??(id===trainer))
 await settle()
 return result
}
async function tick(){await handle.run();await settle();assert.deepEqual(warnings,[])}
try{
 fs.cpSync(path.join(root,'world/shiokaze/shared'),path.join(scratch,'shared'),{recursive:true})
 process.chdir(scratch)
 const schema=describeTool(pluginSkillText(api),{name:'send_message',parameters:{type:'object',properties:{text:{type:'string'}}}},{stickers:'gif-wave'})
 assert.match(schema.parameters.properties.text.description,/#встреча/)
 assert.match(schema.parameters.properties.text.description,/gif-wave/)
 world=loadWorld(path.join(scratch,'shared/wiki'))
 for(const id of cast)setPlace(id,'yard')
 const loc={world,record:async id=>places.get(id),placeOf:async id=>standing(id)}
 const stage=campusStage(api,base)
 await base.setPlayer(trainer,{id:'user:test',name:'Player'},at)
 const db=mirroredStore(new Map(),()=>at)
 messaging=new Messaging({api,store:db,conversations:store(),outbox:store(),clock,
  release:AbortSignal.abort(),ensureSession:async copy=>'session:'+copy.sessionKey,
  append:async(m,c)=>m.id+':'+c.agentId,publish:async()=>{},
  receive:async(id,item)=>inbox.push({id,item}),warn:w=>warnings.push(w),placeOf:loc.placeOf})
 messaging.onEvent(e=>{if(e.type==='message')history.push(e.delivery)})
 const perception={receive:async(id,event)=>{perceived.push({id,event:STIMULUS.parse(event)})}}
 async function boot(){
  if(active){active.abort();await service.stop()}
  active=new AbortController()
  const bindings={}
  ;[extension]=campusExtensions(api,clock,stage,loc,()=>({tasks,perception,messaging}),bindings)
  bindings.attach(messaging)
  assert.deepEqual(extension.startTaskParametersFor(trainer),{})
  service.start({scheduler:{signal:active.signal,schedule:h=>{handle=h}}})
 }
 await boot()
 time('06 07:30')
 await send(a,b,'После занятий прогуляемся? #встреча 06.04 15:00 yard 30',{brain:true})
 assert.ok(await plan(a,b),'proposal not stored')
 await assert.rejects(send(a,b,'#иду 06.04 15:00 yard'),/получатель|роль/)
 requests--
 assert.ok(!(await plan(a,b)).accepted)
 await send(b,a,'Давай! #иду 06.04 15:00 yard',{requestId:'accept',brain:true})
 assert.equal((await plan(a,b)).accepted,true)
 await send(c,trainer,'Пойдём за пирожными? #встреча 06.04 17:00 shop 30')
 await send(trainer,c,'Сегодня не выйдет. #нет 06.04 17:00 shop 30')
 assert.equal(await plan(c,trainer),undefined)
 time('06 14:32')
 setPlace(a,'track');setPlace(b,'miho')
 await start(a,'working',55,{practice:'speed'})
 await start(b,'sleeping',20)
 await tick()
 assert.equal(perceived.length,1)
 assert.equal(perceived[0].id,a)
 assert.match(perceived[0].event.text,/дорогу/)
 await boot()
 await tick()
 assert.equal(perceived.length,1)
 time('06 14:53')
 await start(b,'having fun',5)
 await tick()
 assert.equal(perceived.length,2)
 assert.equal(perceived[1].id,b)
 const walk=async(id,to)=>{
  const from=standing(id).placeId,minutes=routeBetween(world.map,from,to).minutes
  await start(id,'traveling',minutes,{where:to})
  assert.equal(standing(id),undefined)
 }
 await walk(b,'yard')
 time('06 14:55')
 await walk(a,'yard')
 time('06 15:02')
 assert.equal(standing(a).placeId,'yard')
 assert.equal(standing(b).placeId,'yard')
 await tick()
 assert.ok(await plan(a,b),'co-location alone is not a meeting')
 const hello=await send(a,b,'Вот ты где!',{aloud:true})
 assert.ok(await plan(a,b),'one line is not a conversation')
 const room=(await messaging.listChats(b)).find(x=>x.kind==='huddle')
 assert.ok(room)
 await send(b,a,'Пошли к клумбам?',{room:room.sessionKey})
 assert.equal(await plan(a,b),undefined)
 assert.match((await start(a,'socializing',15)).aside,/разговор/)
 assert.match((await start(b,'socializing',15)).aside,/разговор/)
 assert.equal((await start(a,'socializing',10)).aside,undefined)
 assert.equal((await get()).cup.players[a],undefined)
 assert.equal((await start(d,'having fun',5)).aside,undefined)
 console.log('06.04 · explicit consent, trainer refusal, busy, sleep, real route and reciprocal huddle OK')
 time('07 08:00')
 assert.match((await start(a,'having fun',10)).aside,/Вчера вы разговаривали/)
 assert.equal((await start(d,'having fun',10)).aside,undefined)
 time('07 08:15')
 assert.equal((await start(a,'having fun',5)).aside,undefined)
 await send(a,c,'#встреча 07.04 12:00 shop 30')
 await send(c,a,'#иду 07.04 12:00 shop')
 await send(c,a,'Можно позже? #перенос 07.04 14:00 cafeteria 45')
 await assert.rejects(send(c,a,'#иду 07.04 14:00 cafeteria'),/получатель|роль/)
 requests--
 assert.ok(!(await plan(a,c)).accepted)
 await send(a,c,'#иду 07.04 14:00 cafeteria')
 assert.ok((await plan(c,a)).accepted)
 await send(c,a,'#отмена 07.04 14:00 cafeteria')
 assert.equal(await plan(a,c),undefined)
 await send(b,trainer,'#встреча 07.04 16:00 gym 15')
 await assert.rejects(send(trainer,b,'#иду 07.04 16:00 gym',{player:false}),/получатель|роль/)
 requests--
 assert.ok(!(await plan(b,trainer)).accepted)
 await send(trainer,b,'#иду 07.04 16:00 gym',{requestId:'human-yes'})
 assert.ok((await plan(b,trainer)).accepted)
 await base.setPlayer(trainer,undefined,at)
 assert.equal(await stage.isSimulated(trainer),false)
 assert.ok(!(await stage.simulated(cast)).includes(trainer))
 time('07 16:16')
 await tick()
 const missed=await start(b,'having fun',5)
 assert.match(missed.aside,/Время встречи прошло/)
 assert.ok(!missed.aside.includes('не приш'))
 assert.equal((await get()).planNotes?.[trainer],undefined)
 console.log('07.04 · counterproposal, cancellation, human-only trainer, no assumed reason OK')
 time('08 08:00')
 await send(a,b,'#встреча 08.04 11:00 track 30')
 await send(c,b,'#встреча 08.04 12:00 hall 30')
 await send(b,c,'#иду 08.04 12:00 hall',{requestId:'wed-yes'})
 await boot()
 await send(b,c,'#иду 08.04 12:00 hall',{requestId:'wed-yes'})
 time('09 09:00')
 await tick()
 assert.deepEqual((await get()).plans,{})
 assert.deepEqual((await get()).planNotes,{})
 assert.deepEqual((await get()).board,[])
 assert.ok(!history.some(d=>d.params.text.includes('#')))
 assert.match(history[0].params.text,/📅 Приглашение · 06.04 15:00 · Двор трёх богинь · 30 мин/)
 assert.equal(history.length,requests-1)
 assert.ok(!perceived.some(e=>[d,trainer].includes(e.id)))
 assert.ok(!inbox.some(e=>e.id===d))
 assert.equal(perceived.length,2)
 console.log('08–09.04 · ignored proposal, restart, duplicate, skipped window, outsider privacy OK')
 console.log({acceptedMessages:history.length,extraMessages:history.length-requests+1,personalReminders:perceived.length})
 if(process.argv.includes('--ui')){
  const {playPanel}=await import('./meeting-playtest.mjs')
  await playPanel({engine,messaging,trainer,peer:b,now:at,settle,plan,load,boot})
 }
}finally{
 active?.abort()
 await service?.stop()
 messaging?.dispose()
 process.chdir(original)
 fs.rmSync(scratch,{recursive:true,force:true})
}
