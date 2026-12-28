// Canonical Messaging deliveries only. No raw chat history in the campus store.
// A pair has one current proposal. The DM itself carries the activity and tone.
export function sharedPlans(io,people,notice){
 const minute=60000,day=1440*minute
 const trainer=id=>/^trainer_[a-z][a-z0-9_]{1,23}$/.test(id)
 const known=id=>people.has(id)||trainer(id)
 const pair=(a,b)=>[a,b].sort().join(':')
 const other=(p,id)=>p.from===id?p.to:p.from
 const includes=(p,id)=>p.from===id||p.to===id
 const label=(p,id)=>people.get(other(p,id))??other(p,id)
 const values=(p,id)=>({who:label(p,id),when:p.ref.slice(0,11)+'–'+new Date(p.until).toISOString().slice(11,16),where:(io.title(p.where)??p.where)+' / '+p.where})
 const proposals=s=>Object.values(s.plans??{})
 const ref=/(?:^|\s)#(встреча|перенос|иду|нет|отмена) (\d{2})\.(\d{2}) ([01]\d|2[0-3]):([0-5]\d) ([^\r\n]{1,90}?)(?: (15|30|45|60|90))?$/u
 function parse(d){
  if(typeof d.params?.text!=='string'||!Number.isSafeInteger(d.sequence)||!Number.isSafeInteger(d.timestamp)||!known(d.sender)||
    (trainer(d.sender)&&d.byPlayer!==true)||!d.audience.includes(d.sender)||
    (d.params.type&&d.params.type!=='speech'))return
  if(d.chatId.startsWith('huddle:'))return {aloud:true}
  if(!d.chatId.startsWith('direct:')||d.audience.length!==2)return
  const to=d.audience.find(x=>x!==d.sender)
  if(!to||!known(to)||(!people.has(to)&&!people.has(d.sender)))return
  const m=ref.exec(d.params.text.trim().toLowerCase())
  if(!m)return
  const [,action,dd,mm,h,mn,place,length]=m
  const where=io.title(place)?place:io.placeId?.(place)
  if(!where)return
  const offer=action==='встреча'||action==='перенос'
  if(offer&&!length)return
  const stamp=dd+'.'+mm+' '+h+':'+mn+' '+where
  return {to,stamp,action,offer,where,length:Number(length),dd,mm,h,mn,offset:m.index}
 }
 function remove(s,p){
  delete s.plans[pair(p.from,p.to)]
  s.notices=s.notices.filter(n=>n.plan!==p.key)
 }
 function recap(s,p,when,met){
  for(const id of [p.from,p.to]){
   if(!people.has(id))continue
   s.planNotes??={}
   s.planNotes[id]={at:when,who:other(p,id),where:p.where,met}
   // One recent, mutually witnessed meeting. No transcript or inferred outcome.
   if(met){
    s.recentMeeting??={}
    s.recentMeeting[id]={at:when,who:other(p,id),where:p.where}
   }
  }
 }
 function close(s,now){
  for(const p of proposals(s)){
   if(p.until>now)continue
   if(p.accepted&&now-p.until<15*minute)recap(s,p,p.until,false)
   remove(s,p)
  }
  for(const [id,n] of Object.entries(s.planNotes??{}))if(now-n.at>=60*minute)delete s.planNotes[id]
 }
 async function observe(s,d,cmd){
  if(d.sequence<=(s.planSequence??-1))return false
  const at=d.timestamp,id=d.sender
  if(cmd.aloud){
   // A witnessed exchange requires two voices, the same actual conversation,
   // mutual audience, both at the agreed location, within the agreed window.
   let changed=false
   for(const p of proposals(s)){
    if(!p.accepted||at<p.start||at>=p.until||!includes(p,id)||!d.audience.includes(other(p,id)))continue
    if(!await io.present(p.from,p.where,at)||!await io.present(p.to,p.where,at))continue
    if(p.heard?.room===d.chatId&&p.heard.by!==id&&at-p.heard.at<=15*minute&&at>=p.heard.at){
     recap(s,p,at,true)
     remove(s,p)
    }else p.heard={by:id,at,room:d.chatId}
    changed=true
   }
   if(changed)s.planSequence=d.sequence
   return changed
  }
  const {to,stamp,action,offer,where,dd,mm,h,mn,length}=cmd
  if(!io.title(where))return false
  s.planSequence=d.sequence
  close(s,at)
  const k=pair(id,to),old=s.plans?.[k]
  if(offer){
   const year=new Date(at).getUTCFullYear()
   const start=[year,year+1].map(y=>Date.UTC(y,+mm-1,+dd,+h,+mn)).find(t=>{
    const dt=new Date(t)
    return dt.getUTCDate()===+dd&&dt.getUTCMonth()===+mm-1&&t>at&&t-at<=7*day
   })
   if(start===undefined||!!old!==(action==='перенос')||old?.ref===stamp)return true
   if(old)remove(s,old)
   s.plans??={}
   s.plans[k]={from:id,to,ref:stamp,where,start,until:start+length*minute,key:d.sequence,alerted:[]}
  }else if(old?.ref===stamp&&(!length||old.until-old.start===length*minute)){
   if(action==='отмена'||(action==='нет'&&old.to===id))remove(s,old)
   else if(action==='иду'&&old.to===id&&!old.accepted&&at<old.until){old.accepted=true;old.confirmation=d.sequence}
  }
  return true
 }
 async function advance(s,now){
  close(s,now)
  const alerted=new Set()
  for(const p of proposals(s).sort((a,b)=>a.start-b.start)){
   if(!p.accepted||now<p.start-45*minute||p.until-now<2*minute)continue
   for(const id of [p.from,p.to]){
    if(!people.has(id)||p.alerted.includes(id)||!await io.simulated(id))continue
    const task=await io.task(id)
    if(task?.type==='sleeping'||task?.type==='traveling')continue
    const pos=await io.place(id)
    if(!pos||pos===p.where||s.waits?.[id]?.who===other(p,id))continue
    const eta=io.minutes(pos,p.where)
    const freeAt=Date.parse(task?.endAt)
    const busy=freeAt>now&&freeAt+(eta??0)*minute>p.start
    const clash=proposals(s).some(q=>q!==p&&q.accepted&&includes(q,id)&&q.start<p.until&&p.start<q.until)
    if(now<p.start-(busy||clash?45:Math.min(45,(eta??10)+5))*minute)continue
    if(alerted.has(id)||now-(s.planAttention?.[id]??-Infinity)<20*minute)continue
    const section=busy||clash||eta===undefined||now+eta*minute>=p.until?'plan-conflict':'plan-reminder'
    const msg=io.text(section,{...values(p,id),minutes:eta??'?'})
    notice(s,id,'plan:'+p.key,now,msg,{plan:p.key,expires:Math.min(p.until,now+10*minute)})
    p.alerted.push(id)
    alerted.add(id)
    s.planAttention??={}
    s.planAttention[id]=now
   }
  }
 }
 async function valid(s,n,now){
  const p=proposals(s).find(p=>p.key===n.plan)
  if(!p?.accepted||now>=n.expires||now>=p.until||!includes(p,n.id))return false
  const pos=await io.place(n.id)
  return Boolean(pos)&&pos!==p.where
 }
 function aside(s,t){
  const note=s?.planNotes?.[t.agentId]
  if(!note||t.at<note.at||t.at-note.at>=60*minute)return
  if(s.waits?.[t.agentId]?.who===note.who&&!note.met)return
  return io.text(note.met?'plan-met':'plan-elapsed',{who:people.get(note.who)??note.who,where:io.title(note.where)??note.where})
 }
 // Preview on a disposable snapshot using the same rules as the actual delivery.
 async function preview(s,d,cmd,expected){
  const k=pair(d.sender,cmd.to)
  close(s,d.timestamp)
  const before=s.plans?.[k]
  if(expected!==undefined&&expected!==(before?.confirmation??before?.key??0))
   throw Error('План изменился. Проверьте последнее сообщение о встрече.')
  const prior=JSON.stringify(before)
  await observe(s,d,cmd)
  if(prior===JSON.stringify(s.plans?.[k])){
   if(cmd.offer&&cmd.action==='встреча'&&before)throw Error('У вас уже есть план. Выберите перенос или отмену.')
   if(cmd.action==='встреча'||(cmd.action==='перенос'&&before))throw Error('Выберите другое время в ближайшие семь игровых дней.')
   if(cmd.action==='иду'&&before?.from===d.sender)throw Error('Ответить может только получатель приглашения.')
   throw Error('Нет подходящего приглашения. Проверьте время, место и последний ответ.')
  }
  return format(d,cmd)
 }
 function format(d,cmd){
  const names={встреча:'Приглашение',перенос:'Новое время',иду:'Согласие',нет:'Отказ',отмена:'Отмена'}
  const prefix=d.params.text.trim().slice(0,cmd.offset).trimEnd()
  const card='📅 '+names[cmd.action]+' · '+cmd.stamp.slice(0,11)+' · '+io.title(cmd.where)+(cmd.length?' · '+cmd.length+' мин':'')
  return prefix?prefix+'\n'+card:card
 }
 return {parse,observe,advance,valid,aside,preview,format}
}
