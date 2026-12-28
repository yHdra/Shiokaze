import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import * as engine from './race-core.mjs'
import {seasonAPI} from './season.mjs'
const root=fileURLToPath(new URL('../',import.meta.url))
const read=name=>JSON.parse(fs.readFileSync(path.join(root,'data',name+'.json'),'utf8'))
export const data={characters:read('characters'),skills:read('skills')}
export const cup=seasonAPI(data,engine)
export function call(state,actor,op,args={}){
 const readOnly=['get_stats','get_race_protocol'].includes(op)
 if(!readOnly&&actor!=='operator'){
  if(!['register_race','withdraw','choose_training','unlock_skill'].includes(op)||actor!=='character:'+args.id)
   throw Error('Нет прав на действие')
 }
 const result=cup.command(state,op,args)
 if(readOnly)return {state,result}
 if(op==='simulate_race')return {state:result.state,result:result.fact}
 return {state:result,result:{ok:true}}
}
export function digest(fact){
 if(!fact)return null
 return {event:fact.type,round:fact.round,place:fact.place,top:fact.rows.slice(0,3).map(r=>r.slice(0,2)),count:fact.rows.length}
}
export function budget(){
 const table=[]
 for(const n of [8,26]){
  let s=cup.fresh()
  const ids=data.characters.slice(0,n).map(c=>c.id)
  for(const id of ids)s=cup.command(s,'register_race',{id,consent:true})
  const {fact}=cup.command(s,'simulate_race',{round:0})
  const bytes=v=>Buffer.byteLength(JSON.stringify(v))
  const day=ids.reduce((sum,id)=>sum+bytes({id,stats:cup.stats(s,id).stats,choices:engine.STATS.concat('rest')}),0)
  table.push({n,protocol:bytes(fact),digest:bytes(digest(fact)),day,raceLimit:768+256+n*(384+80),dayLimit:n*(512+64)})
 }
 return table
}
if(import.meta.main){
 const [op,file]=process.argv.slice(2)
 if(op==='budget')console.table(budget())
 else{
  const args=file?JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')):{}
  const dir=path.join(root,'.local/cup')
  fs.mkdirSync(dir,{recursive:true})
  const events=fs.readdirSync(dir).filter(x=>/^\d{8}\.json$/.test(x)).sort()
  const state=events.length?JSON.parse(fs.readFileSync(path.join(dir,events.at(-1)))):cup.fresh()
  const out=call(state,'operator',op,args)
  if(out.state!==state)fs.writeFileSync(path.join(dir,String(events.length+1).padStart(8,'0')+'.json'),JSON.stringify(out.state),{flag:'wx'})
  console.log(JSON.stringify(out.result,null,2))
 }
}
