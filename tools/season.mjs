// Pure season rules. The host supplies the existing deterministic engine.
export function seasonAPI(data,engine) {
 const people=new Map(data.characters.map(c=>[c.id,c]))
 const events=[
  ['Весенний спринт',1200,'turf','12 апреля'],
  ['Кубок грунта',1600,'dirt','19 апреля'],
  ['Длинный поворот',2400,'turf','26 апреля'],
  ['Миля ветра',1600,'turf','3 мая']
 ]
 const awards=[10,7,5,4,3,2,1,1]
 const skills=data.skills.filter(s=>s.type==='common'&&!engine.DEFAULT_COMMON_SKILLS.includes(s.id))
 function fresh(seed=42){
  if(!Number.isSafeInteger(seed)||seed<0||seed>2147483640)throw Error('Seed от 0 до 2147483640')
  return {version:1,seed,history:[],replays:[],entries:{},players:{},rain:false}
 }
 function check(ok,msg){if(!ok)throw Error(msg)}
 function standings(s){
  const score=new Map(),clubs=new Map()
  for(const h of s.history){
   const seen=new Set()
   for(const [id,,points,team] of h.rows){
    score.set(id,(score.get(id)||0)+points)
    if(team&&!seen.has(team)){clubs.set(team,(clubs.get(team)||0)+points);seen.add(team)}
   }
  }
  const rank=m=>[...m].sort(([a,x],[b,y])=>y-x||(a===b?0:a<b?-1:1))
  return {individual:rank(score),teams:rank(clubs)}
 }
 function eligible(s){
  return s.history.length===3?standings(s).individual.slice(0,8).map(([id])=>id):
    s.history.length<3?[...people.keys()]:[]
 }
 function stats(s,id){
  check(people.has(id),'Неизвестный ID')
  return structuredClone(s.players[id]??{stats:people.get(id).baseStats,skills:[],xp:0,week:-1})
 }
 function command(source,op,args={}){
  const s=structuredClone(source),week=s.history.length
  const {id,team='',action,skill,consent}=args
  if(op==='get_stats')return stats(s,id)
  if(op==='get_race_protocol')return s.history[args.index??week-1]??null
  check(week<4,'Сезон завершён')
  if(op==='weather'){s.rain=Boolean(args.rain);return s}
  if(op==='simulate_race'){
   check(args.round===week,'Этот этап уже закрыт')
   check(!s.rain,'Ливень. Старт отложен до разрешения судей.')
   const ids=Object.keys(s.entries).sort()
   check(ids.length>=2,'Нужны хотя бы две заявки')
   const [title,distance,surface,date]=events[week]
   const options={ids,distance,surface,seed:s.seed+week,statsByRunner:{},extraSkillsByRunner:{}}
   for(const key of ids){
    const p=stats(s,key)
    options.statsByRunner[key]=p.stats
    options.extraSkillsByRunner[key]=p.skills
   }
   const result=engine.simulateRace({...options,telemetry:false},data)
   const rows=result.results.map(({id,timeText,place})=>{
    const p=stats(s,id)
    p.xp+=1
    s.players[id]=p
    return [id,timeText,(awards[place-1]??0)*(week===3?2:1),s.entries[id]]
   })
   const fact={type:'race.finished',round:week+1,title,date,place:'racecourse',distance,surface,seed:options.seed,rows}
   s.history.push(fact)
   ;(s.replays??=[]).push(options)
   s.entries={}
   return {state:s,fact,options}
  }
  const p=stats(s,id)
  if(op==='withdraw'){delete s.entries[id];return s}
  check(consent===true,'Нужно согласие участницы')
  if(op==='register_race'){
   check(eligible(s).includes(id),'Не прошла отбор')
   check(['','north','south'].includes(team),'Неизвестная команда')
   check(!Object.hasOwn(s.entries,id),'Уже записана')
   s.entries[id]=team
  }else if(op==='choose_training'){
   check(p.week!==week,'На этой неделе занятие уже было')
   check([...engine.STATS,'rest'].includes(action),'Неизвестное занятие')
   p.stats=engine.applyTraining({...people.get(id),baseStats:p.stats},action).stats
   p.week=week
   if(action!=='rest')p.xp++
   s.players[id]=p
  }else if(op==='unlock_skill'){
   check(skills.some(x=>x.id===skill)&&!p.skills.includes(skill),'Недоступный навык')
   check(p.xp>=2,'Нужны два очка опыта')
   p.xp-=2
   p.skills.push(skill)
   s.players[id]=p
  }else throw Error('Неизвестная операция')
  return s
 }
 return {events,skills,fresh,command,standings,eligible,stats}
}
