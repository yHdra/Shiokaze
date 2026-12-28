import {sharedPlans} from './plans.mjs'
// One state per Kazusa world. Only Taskman can commit a choice for the acting character.
const MIN=60000, DAY=1440*MIN, WEEK=7*DAY
const FIRST=Date.UTC(2026,3,12,10)
const fields=['speed','stamina','power','guts','wisdom']
const places=['track','gym','pool']
const names=['Скорость','Выносливость','Сила','Стойкость','Мудрость']
export function createLife(io,cup,data){
 const people=new Map(data.characters.map(c=>[c.id,c.name_ru]))
 const text=io.text
 const key=Symbol.for('shiokaze.campus.jobs')
 function serial(job){
  const next=(globalThis[key]??Promise.resolve()).then(job)
  globalThis[key]=next.catch(()=>{})
  return next
 }
 const weekAt=at=>Math.max(0,Math.floor((at-FIRST+WEEK)/WEEK))
 const due=s=>FIRST+s.week*WEEK
 function initial(at){
  const week=weekAt(at-10*MIN-1)
  return {version:1,week,cup:cup.fresh(42+week),pending:{},notices:[],reminded:false,board:[]}
 }
 async function load(at){
  const s=await io.load()
  if(s&&s.version!==1)throw Error('Unknown Shiokaze state version')
  return s?structuredClone(s):initial(at)
 }
 function notice(s,id,event,at,message,meta={}){
  const uid='shiokaze:'+event+':'+id
  if(!s.notices.some(n=>n.uid===uid))s.notices.push({uid,id,at,message,...meta})
 }
 const plans=sharedPlans(io,people,notice)
 function message(d){
  const cmd=plans.parse(d)
  if(!cmd)return Promise.resolve()
  return serial(async()=>{
   const s=await load(d.timestamp)
   if(await plans.observe(s,d,cmd))await io.save(s)
  })
 }
 // Only explicit commands use this path. Never hold the campus writer while
 // calling Messaging: its own queue can be needed by company() on another turn.
 function attach(messaging){
  const key=Symbol.for('shiokaze.originalSend')
  const original=messaging[key]??=messaging.send.bind(messaging)
  messaging.send=async(sender,name,input,check,roster,byPlayer)=>{
   const send=params=>original(sender,name,params,check,roster,byPlayer)
   const ui=input.requestId?.startsWith('meeting:')
   const to=input.sessionKey?input.sessionKey.match(/(?:^|:)chat:direct:([a-z0-9_]+)$/)?.[1]:
    (!input.aloud&&input.members?.length===1?input.members[0]:undefined)
   const tagged=/(?:^|\s)#(?:встреча|перенос|иду|нет|отмена) \d\d\.\d\d \d\d:\d\d [^\r\n`]+$/iu.test(input.text)
   if(!to||input.type&&input.type!=='speech'||!tagged||input.text.trimStart().startsWith('>')){
    if(ui)throw Error('Откройте личный чат и проверьте параметры встречи.')
    return send(input)
   }
   const job=async()=>{
    check?.()
    const d={sender,byPlayer,audience:[sender,to],chatId:'direct:preview',params:input,
     timestamp:io.now().simTime,sequence:Number.MAX_SAFE_INTEGER}
    const cmd=plans.parse(d)
    if(!cmd||!io.title(cmd.where))throw Error('Проверьте роль, дату, время и место встречи.')
    let expected
    if(ui){
     const [,actor,peer,ref]=input.requestId.split(':')
     if(!byPlayer||actor!==sender||peer!==to)throw Error('Роль или собеседник изменились. Откройте чат заново.')
     expected=Number(ref)
    }
    const previous=await messaging.acceptedSend(sender,input.requestId)
    const snapshot=await load(d.timestamp)
    const text=previous?plans.format(d,cmd):await plans.preview(snapshot,d,cmd,expected)
    const result=await send({...input,text})
    const receipt=result.message
    if(!result.chatId.startsWith('direct:')||result.recipients.length!==1||result.recipients[0]!==to)
     throw Error('Не удалось подтвердить участников встречи.')
    await serial(async()=>{
     const s=await load(receipt.timestamp)
     if(previous){
      if(s.planReceipts?.includes(receipt.sequence))return
      throw Error('Сообщение уже в истории. Подтверждение действия недоступно.')
     }
     const actual={...d,chatId:result.chatId,timestamp:receipt.timestamp,sequence:receipt.sequence}
     try{
      await plans.preview(s,actual,cmd,expected)
      s.planReceipts=[...(s.planReceipts??[]).slice(-63),receipt.sequence]
      await io.save(s)
     }catch{
      throw Error('Сообщение доставлено, но запись плана не подтверждена. Проверьте время и повторите действие.')
     }
    })
    return result
   }
   const queue=Symbol.for('shiokaze.meeting.actions')
   const next=(globalThis[queue]??Promise.resolve()).then(job)
   globalThis[queue]=next.catch(()=>{})
   return next
  }
 }
 async function finish(s,id,now,transition){
  const p=s.pending[id]
  if(!p)return
  const task=await io.task(id)
  if(task?.id!==p.task){
   if(transition||now>p.begin+MIN)delete s.pending[id]
   return
  }
  const end=Date.parse(task.endAt)
  if(now<end){
   if(transition){delete s.pending[id];return text('interrupted')}
   return
  }
  delete s.pending[id]
  if(!await io.simulated(id)||await io.place(id)!==p.where||p.week!==s.week)return
  const old=cup.stats(s.cup,id)
  let message=text('same')
  if(old.week!==s.cup.history.length){
   s.cup=cup.command(s.cup,'choose_training',{id,action:p.action,consent:true})
   const gain=cup.stats(s.cup,id).stats[p.action]-old.stats[p.action]
   if(gain)message=text('done',{stat:names[fields.indexOf(p.action)],gain})
  }
  const company=await io.company(id,p.begin,end)
  const contact=company.find(c=>c.inPerson&&c.id.startsWith('trainer_'))??company.find(c=>c.inPerson&&people.has(c.id))
  if(contact?.name)message+=' '+text('company',{name:contact.name})
  if(transition)return message
  if(now-end<30*MIN)notice(s,id,'practice:'+p.task,end,message)
 }
 async function progress(s,at){
  const end=due(s)
  const i=s.cup.history.length
  const [title,distance,surface]=cup.events[i]
  for(const id of Object.keys(s.pending))await finish(s,id,at,false)
  if(at<end){
   if(!s.reminded&&at>=end-50*MIN&&at<end-15*MIN){
    for(const id of Object.keys(s.cup.entries)){
     if(await io.simulated(id)&&(await io.task(id))?.type!=='sleeping')notice(s,id,'reminder:'+s.week,at,text('reminder',{title}))
    }
    s.reminded=true
   }
   return
  }
  // After a large time skip current whereabouts cannot establish past attendance.
  if(at-end>10*MIN){
   s.week=weekAt(at)
   s.cup={...cup.fresh(42+s.week),players:carry(s.cup)}
   s.reminded=false
   s.pending={}
   return
  }
  const here=[]
  for(const id of people.keys()){
   if(await io.simulated(id)&&await io.place(id)==='racecourse'&&(await io.task(id))?.type!=='sleeping')here.push(id)
  }
  for(const id of Object.keys(s.cup.entries))if(!here.includes(id))delete s.cup.entries[id]
  const date=new Date(end).toISOString()
  let fact
  if(Object.keys(s.cup.entries).length>=2){
   const outcome=cup.command(s.cup,'simulate_race',{round:i})
   s.cup=outcome.state
   fact={...outcome.fact,date}
  }else{
   fact={type:'race.cancelled',round:i+1,title,date,place:'racecourse',distance,surface,rows:[]}
   s.cup.history.push(fact)
   s.cup.entries={}
  }
  const podium=fact.rows.slice(0,3).map(([id,t],j)=>(j+1)+'. '+people.get(id)+' '+t).join(', ')
  for(const id of here){
   const index=fact.rows.findIndex(row=>row[0]===id)
   let msg=fact.rows.length?text('result',{title,podium}):text('cancelled',{title})
   if(index>=0)msg+=' '+text('personal',{place:index+1,time:fact.rows[index][1]})
   if(index>=0||fact.rows.length)notice(s,id,'result:'+s.week,end,msg)
  }
  s.board.push({...fact,standings:cup.standings(s.cup).individual})
  s.board=s.board.slice(-8)
  s.reminded=false
  s.week++
  if(s.cup.history.length===4)s.cup={...cup.fresh(42+s.week),players:carry(s.cup)}
 }
 function carry(c){
  return Object.fromEntries(Object.entries(c.players).map(([k,p])=>[k,{...p,week:-1}]))
 }
 // Personal intentions, never evidence of another person's consent or actions.
 // At most one aside per free transition. No timers or extra model calls.
 const kinds=['promise','project']
 const eligible=t=>t.kind==='started'&&!['traveling','sleeping'].includes(t.params.type)
 function updateIntentions(s,t,reminder){
  const id=t.agentId
  if(!eligible(t))return
  const notes=s.intentions?.[id]??{}
  if(reminder?.kind==='meeting'){
   if(s.recentMeeting?.[id]?.at===reminder.at){
    s.recentMeeting[id].shown=t.at
   }
  }else if(reminder){
   const item=notes[reminder.kind]
   if(item?.at===reminder.at&&item.text===reminder.text)item.shown=t.at
  }
  for(const kind of kinds){
   const value=t.params[kind]
   if(typeof value!=='string')continue
   const line=value.trim().replace(/\s+/gu,' ')
   if(line==='-')delete notes[kind]
   else if(line&&line.length<=160&&notes[kind]?.text!==line)notes[kind]={text:line,at:t.at}
  }
  if(Object.keys(notes).length){
   s.intentions??={}
   s.intentions[id]=notes
  }else if(s.intentions)delete s.intentions[id]
 }
 async function nextIntention(t){
  if(!eligible(t)||!people.has(t.agentId)||!io.now().speed||!await io.simulated(t.agentId))return
  const s=await io.load()
  const notes=s?.intentions?.[t.agentId]??{}
  if(t.params.practice||t.params.meet||t.params.waitFor)return
  const hour=new Date(t.at).getUTCHours()
  if(hour<7||hour>=22)return
  const recent=s?.recentMeeting?.[t.agentId]
  if(Object.values(notes).some(n=>n.shown&&t.at-n.shown<4*60*MIN))return
  if(recent?.shown&&t.at-recent.shown<4*60*MIN)return
  if(recent&&!recent.shown&&Math.floor(t.at/DAY)===Math.floor(recent.at/DAY)+1&&t.at-recent.at<36*60*MIN&&t.at-recent.at>=6*60*MIN){
   return {kind:'meeting',at:recent.at,aside:text('after-meeting',{who:people.get(recent.who)??recent.who,where:io.title(recent.where)??recent.where})}
  }
  const lastShown=k=>notes[k]?.shown??0
  for(const kind of [...kinds].sort((a,b)=>lastShown(a)-lastShown(b))){
   const item=notes[kind]
   if(!item||t.params[kind]!==undefined||t.at-item.at>=WEEK)continue
   const last=item.shown??item.at
   if(t.at-last<6*60*MIN||Math.floor(last/DAY)>=Math.floor(t.at/DAY))continue
   return {...item,kind,aside:text(kind,{line:item.text})}
  }
 }
 async function commit(t,task,reminder){
  const id=t.agentId
  if(t.kind==='delayed'||!people.has(id)||!await io.simulated(id))return
  const {practice,meet,waitFor}=t.params
  const now=io.now()
  if(!now.speed)return
  const s=await load(now.simTime)
  if(reminder||kinds.some(k=>t.params[k]!==undefined))updateIntentions(s,t,reminder)
  if(!reminder&&!kinds.some(k=>t.params[k]!==undefined)&&!practice&&!meet&&!waitFor&&!s.pending[id]&&!s.waits?.[id]&&!s.planNotes?.[id])return
  if(s.planNotes?.[id]?.at<=t.at)delete s.planNotes[id]
  if(s.waits)delete s.waits[id]
  if(typeof waitFor==='string'&&waitFor!==id&&(people.has(waitFor)||/^trainer_[a-z][a-z0-9_]{1,23}$/.test(waitFor))
      &&task.type!=='sleeping'&&task.type!=='traveling'){
   s.waits??={}
   s.waits[id]={task:task.id,from:t.at,who:waitFor}
  }
  const notes=[]
  const prior=await finish(s,id,t.at,true)
  if(prior)notes.push(prior)
  if(t.at>=due(s))await progress(s,t.at)
  const where=await io.place(id)
  if(practice){
   if(!fields.includes(practice)||!places.includes(where)||task.duration<15||task.type==='traveling'||task.type==='sleeping'||t.params.where!==where)
    notes.push(text('invalid'))
   else if(cup.stats(s.cup,id).week===s.cup.history.length)notes.push(text('limit'))
   else{
    s.pending[id]={task:task.id,begin:t.at,action:practice,where,week:s.week}
    notes.push(text('started'))
   }
  }
  if(meet==='withdraw'){
   s.cup=cup.command(s.cup,'withdraw',{id})
   s.notices=s.notices.filter(n=>n.uid!=='shiokaze:reminder:'+s.week+':'+id)
   notes.push(text('left'))
  }else if(meet==='info'||meet==='enter'){
   const [title,distance,surface]=cup.events[s.cup.history.length]
   const listed=Object.hasOwn(s.cup.entries,id)
   if(where!=='hall'||task.type==='traveling')notes.push(text('need-hall'))
   else if(t.at%DAY<390*MIN||t.at%DAY>=1200*MIN)notes.push(text('hall-closed'))
   else{
    let status=listed?'listed':'no'
    if(!listed&&t.at>=due(s)-16*60*MIN)status='closed'
    else if(!listed&&!cup.eligible(s.cup).includes(id))status='not-qualified'
    else if(!listed&&meet==='enter'){
     s.cup=cup.command(s.cup,'register_race',{id,consent:true})
     status='yes'
    }
    const date=new Date(due(s)).toLocaleDateString('ru-RU',{timeZone:'UTC'})
    notes.push(text('info',{title,date,distance,surface:surface==='turf'?'трава':'грунт',status:text(status)}))
    const last=s.board.at(-1)
    if(meet==='info'&&last?.rows.length)notes.push(text('result',{title:last.title,podium:last.rows.slice(0,3).map(([who,time])=>people.get(who)+' '+time).join(', ')}))
   }
  }
  if(!io.now().speed)return
  await io.save(s)
  return notes.length?{note:notes.join(' ')}:undefined
 }
 // Taskman reads aside from the prepared transition, privately, only once.
 // A DM recipient can be in company() even without answering. Only a
 // conversation in person establishes that the two actually spoke here.
 async function waitingAside(t){
  const id=t.agentId
  if(t.kind!=='started'||!people.has(id)||!io.now().speed)return
  const s=await io.load()
  if(!await io.simulated(id))return
  const note=plans.aside(s,t)
  if(note)return note
  const w=s?.waits?.[id]
  if(!w)return
  const task=await io.task(id)
  if(task?.id!==w.task)return
  const end=Date.parse(task.endAt)
  if(!Number.isFinite(end)||t.at<end||t.at-end>15*MIN||t.at-w.from>3*60*MIN)return
  const contacts=await io.company(id,w.from,t.at)
  if(contacts.some(c=>c.id===w.who&&c.inPerson))return
  return text('wait-ended',{who:people.get(w.who)??w.who})
 }
 const extension={
  startTaskParameters:{},delayTaskParameters:{},required:[],
  startTaskParametersFor:id=>people.has(id)?{project:{type:'string',maxLength:160},promise:{type:'string',maxLength:160},waitFor:{type:'string',maxLength:40},practice:{type:'string',enum:fields},meet:{type:'string',enum:['info','enter','withdraw']}}:{},
  prepare:async t=>{
   const aside=await waitingAside(t)
   const reminder=aside?undefined:await nextIntention(t)
   return {aside:aside??reminder?.aside,commit:task=>serial(()=>commit(t,task,reminder))}
  }
 }
 let published=''
 async function update(){
  const {simTime:at,speed}=io.now()
  if(!speed)return
  const s=await load(at),before=JSON.stringify(s)
  await progress(s,at)
  await plans.advance(s,at)
  for(const [id,item] of Object.entries(s.recentMeeting??{})){
   if(at-item.at>=36*60*MIN)delete s.recentMeeting[id]
  }
  for(const [id,notes] of Object.entries(s.intentions??{})){
   for(const kind of kinds)if(notes[kind]&&at-notes[kind].at>=WEEK)delete notes[kind]
   if(!Object.keys(notes).length)delete s.intentions[id]
  }
  if(!io.now().speed)return
  if(JSON.stringify(s)!==before)await io.save(s)
  return s
 }
 // Never wait on a brain while holding the task writer's queue.
 const sending=Symbol.for('shiokaze.campus.delivering')
 async function tick(){
  const s=await serial(update)
  if(!s||globalThis[sending])return
  globalThis[sending]=true
  try{
   const received=new Set()
   for(const n of s.notices){
    const now=io.now()
    if(!now.speed)break
    if(n.plan!==undefined&&!await plans.valid(await io.load(),n,now.simTime)){
     received.add(n.uid)
     continue
    }
    const reminder=n.uid.startsWith('shiokaze:reminder:')
    const current=reminder?await io.load():s
    if(reminder&&(!current||n.uid!=='shiokaze:reminder:'+current.week+':'+n.id||
       !Object.hasOwn(current.cup.entries,n.id)||now.simTime>=due(current)-15*MIN)){
     received.add(n.uid)
     continue
    }
    if(now.simTime-n.at<60*MIN&&await io.simulated(n.id)){
     if((await io.task(n.id))?.type==='sleeping')continue
     try{await io.deliver(n)}catch{continue}
    }
    received.add(n.uid)
   }
   if(received.size)await serial(async()=>{
    const latest=await load(io.now().simTime)
    latest.notices=latest.notices.filter(n=>!received.has(n.uid))
    await io.save(latest)
   })
   if(s.board.length&&published!==s.board.at(-1).date){
    await io.publish(s.board)
    published=s.board.at(-1).date
   }
  }finally{globalThis[sending]=false}
 }
 return {extension,tick,message,attach}
}
