import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {root} from './trainers.mjs'
import {roster} from './discord-install.mjs'
import {discordPolicy} from './discord-policy.ts'
import {generate} from './campus-install.mjs'
const engine=path.resolve(process.argv[2])
const src=path.join(engine,'apps/kazusa/plugins/kazusa/src')
const load=f=>import(pathToFileURL(path.join(src,f+'.ts')).href)
const {executeStartTask}=await load('taskman/taskman')
const {createSkillText,describeTool}=await load('skill-text')
const {readStickers}=await load('stickers/stickers')
const {STIMULUS}=await load('perception/types')
const {pictureBytes}=await load('draw')
const shared=path.join(root,'world/shiokaze/shared')
const text=createSkillText({getCandidateRoots:()=>[path.join(shared,'skills'),path.join(engine,'apps/kazusa/shared/skills')]})
const mod=generate(engine).get(path.join(src,'shiokaze-runtime.mjs'))
const {campus}=await import('data:text/javascript;base64,'+Buffer.from(mod).toString('base64'))
const tasks=new Map(), locations=new Map(), inbox=[]
const store={lookup:async id=>tasks.get(id),register:async(id,t)=>tasks.set(id,t)}
let state,board,at=Date.parse('2026-04-06T15:00Z')
const a='special_week',b='silence_suzuka',c='oguri_cap'
const life=campus({
 now:()=>({simTime:at,speed:1}),load:async()=>state,save:async s=>{state=structuredClone(s)},
 simulated:async id=>[a,b,c].includes(id),task:store.lookup,place:async id=>locations.get(id),
 text:(k,args)=>text('shiokaze-life#'+k,args),deliver:async event=>{STIMULUS.parse({id:event.uid,sessionKey:'agent:'+event.id+':tasks',sender:'kazusa:shiokaze',timestamp:event.at,text:event.message});inbox.push(event)},
 company:async()=>[{id:'trainer_aki',name:'Аки',inPerson:true}],
 publish:async facts=>{board=facts}
})
const ext=life.extension
const params=ext.startTaskParametersFor(a)
const schema=describeTool(text,{name:'start_task',parameters:{type:'object',properties:params}})
assert.match(schema.parameters.properties.meet.description,/холле/)
assert.match(schema.parameters.properties.practice.description,/тренера/)
assert.deepEqual(ext.startTaskParametersFor('trainer_aki'),{})
const start=async(id,where,extra={})=>{
 locations.set(id,where)
 const result=await executeStartTask({type:'working',description:'После занятий',duration:20,where,...extra},{
  store,clock:{time:()=>at},agentId:id,minDuration:1,text:(k,v)=>text('kazusa-results#'+k,v),
  prepare:async t=>[await ext.prepare(t)],appendTaskLedgerEntry:async()=>{}
 })
 assert.equal(result.success,true)
 return result.message
}
assert.match(await start(a,'track',{practice:'speed'}),/Занятие началось/)
at+=20*60000
await life.tick()
assert.match(inbox[0].message,/Аки/)
assert.ok(state.cup.players[a].stats.speed>420)
for(const id of [a,b])assert.match(await start(id,'hall',{meet:'enter'}),/принята/)
at=Date.parse('2026-04-12T09:20Z')
await life.tick()
for(const id of [a,b,c])await start(id,'racecourse')
at=Date.parse('2026-04-12T10:00Z')
await life.tick()
assert.equal(board[0].rows.length,2)
assert.equal(inbox.filter(x=>x.uid.includes('result:')).length,3)
assert.ok(!inbox.at(-1).message.includes('Твоё место'))
console.log('Kazusa Taskman OK',inbox.map(n=>n.message))
const actors=roster(),channel='222222222222222222'
let count=0
for(const id of Object.keys(actors)){
 const folder=path.join(root,'world/shiokaze/workspaces',id)
 const {stickers}=readStickers(folder)
 const choices=[...stickers.keys()].filter(k=>k.startsWith('gif-'))
 assert.ok(choices.length)
 assert.ok(text('kazusa-tools#send_message.text',{stickers:choices.join(', ')}).includes(choices[0]))
 for(const k of choices){
  const pic=stickers.get(k)
  assert.equal(pic.contentType,'image/gif')
  const data=await pictureBytes(pic)
  assert.deepEqual(data,fs.readFileSync(path.join(folder,'stickers',k+'.gif')))
  const policy=discordPolicy({guild:'111111111111111111',channels:[channel],active:[id]},actors)
  const out=policy.outgoing(channel,{shiokazeId:id,text:'',file:{data,name:k+'.gif'}})
  assert.equal(out.files[0].name,id+'.gif')
  assert.deepEqual(out.files[0].data,data)
  count++
 }
}
assert.equal(count,73)
console.log('Kazusa GIF → Discord OK',count)
