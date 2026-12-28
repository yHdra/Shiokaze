import test from 'node:test'
import assert from 'node:assert/strict'
import {cup,data,call,budget,digest} from './cup.mjs'
import {simulateRace} from './race-core.mjs'
const ids=data.characters.map(c=>c.id)
const id=ids[0], consent=true
const enter=(s,key,team='')=>cup.command(s,'register_race',{id:key,team,consent})
test('Сезон, отбор, финал, повторы и командный зачёт',()=>{
 let s=cup.fresh()
 for(let round=0;round<4;round++){
  const roster=cup.eligible(s)
  assert.equal(roster.length,round===3?8:26)
  if(round===3)assert.throws(()=>enter(s,ids.find(x=>!roster.includes(x))))
  for(const key of roster)s=enter(s,key,'north')
  const result=cup.command(s,'simulate_race',{round})
  const replay=simulateRace({...result.options,telemetry:false},data)
  assert.deepEqual(result.fact.rows.map(r=>r.slice(0,2)),replay.results.map(r=>[r.id,r.timeText]))
  assert.equal(result.fact.rows[0][2],round===3?20:10)
  assert.ok(!JSON.stringify(result.fact).includes('telemetry'))
  assert.equal(digest(result.fact).top.length,3)
  s=result.state
  assert.throws(()=>cup.command(s,'simulate_race',{round}))
 }
 assert.deepEqual(cup.standings(s).teams,[['north',50]])
 assert.equal(s.history[3].distance,1600)
 assert.throws(()=>enter(s,id))
})
test('Согласие, права, отзыв, погода',()=>{
 let s=cup.fresh()
 assert.throws(()=>call(s,'trainer:aki','register_race',{id,consent}))
 assert.throws(()=>call(s,'character:'+ids[1],'choose_training',{id,consent,action:'speed'}))
 assert.throws(()=>cup.command(s,'register_race',{id}))
 s=enter(s,id)
 assert.throws(()=>enter(s,id))
 assert.deepEqual(cup.command(s,'withdraw',{id}).entries,{})
 assert.throws(()=>cup.command(s,'simulate_race',{round:0}))
 s=enter(s,ids[1])
 assert.throws(()=>cup.command(cup.command(s,'weather',{rain:true}),'simulate_race',{round:0}),/Ливень/)
})
test('Тренировка и навыки сохраняются, чужой уникальный навык закрыт',()=>{
 let s=cup.fresh()
 const train={id,action:'speed',consent}
 s=cup.command(s,'choose_training',train)
 assert.ok(s.players[id].stats.speed>data.characters[0].baseStats.speed)
 assert.throws(()=>cup.command(s,'choose_training',train))
 s=cup.command(enter(enter(s,id),ids[1]),'simulate_race',{round:0}).state
 assert.throws(()=>cup.command(s,'unlock_skill',{id,skill:data.characters[1].uniqueSkill,consent}))
 const skill=cup.skills[0].id
 s=cup.command(s,'unlock_skill',{id,skill,consent})
 assert.equal(s.players[id].xp,0)
 const next=cup.command(enter(enter(s,id),ids[1]),'simulate_race',{round:1})
 assert.deepEqual(next.options.extraSkillsByRunner[id],[skill])
 assert.equal(next.options.statsByRunner[id].speed,s.players[id].stats.speed)
})
test('Сводка и дневные данные помещаются в бюджет',()=>{
 for(const r of budget()){assert.ok(r.digest<384);assert.ok(r.day<512*r.n)}
})
