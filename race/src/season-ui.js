function initCup(){
 const api=seasonAPI(DATA,{DEFAULT_COMMON_SKILLS,STATS,applyTraining,simulateRace})
 const el=k=>document.getElementById('cup'+k)
 const key='shiokaze.cup.v1'
 const teamNames={'':'Лично',north:'Север',south:'Юг'}
 let season=api.fresh(), persistent=true
 try{
  const saved=JSON.parse(localStorage.getItem(key))
  if(saved?.version===1)season=saved
 }catch{persistent=false}
 const note=t=>el('Msg').textContent=t
 function save(next){
  season=next
  try{localStorage.setItem(key,JSON.stringify(next))}catch{persistent=false}
  renderCup()
 }
 function options(node,pairs){
  node.replaceChildren(...pairs.map(([value,label])=>new Option(label,value)))
 }
 options(el('Who'),DATA.characters.map(c=>[c.id,c.name_ru]))
 options(el('Action'),Object.entries(TRAINING_LABELS))
 options(el('Skill'),api.skills.map(s=>[s.id,s.name]))
 function athlete(){
  const p=api.stats(season,el('Who').value)
  el('Stats').textContent=STATS.map(k=>STAT_LABELS[k]+' '+p.stats[k]).join(' · ')+' · Опыт '+p.xp+
   (p.skills.length?' · '+p.skills.map(id=>SKILLS.get(id).name).join(', '):'')
  el('Train').disabled=p.week===season.history.length||season.history.length===4
  el('Learn').disabled=p.xp<2||season.history.length===4
 }
 el('Who').onchange=athlete
 function renderCup(){
  const week=season.history.length, event=api.events[week], count=Object.keys(season.entries).length
  el('Step').textContent=event?'Этап '+(week+1)+' / 4 · '+event[0]+' · заявок '+count:'Итоги сезона'
  el('Title').textContent=event?event[0]:'Кубок разыгран'
  el('Meta').textContent=event?event[3]+' · 10:00 · '+event[1]+' м · '+SURFACE_WORD[event[2]]+' · seed '+(season.seed+week):'Победительница мили — '+runnerName(season.history[3].rows[0][0])
  const list=el('List'),top=list.scrollTop
  list.replaceChildren()
  for(const id of api.eligible(season)){
   const row=document.createElement('div'), label=document.createElement('label')
   const box=document.createElement('input'),team=document.createElement('select')
   box.type='checkbox';box.checked=Object.hasOwn(season.entries,id)
   label.append(box,' '+runnerName(id))
   team.setAttribute('aria-label','Зачёт · '+runnerName(id))
   options(team,Object.entries(teamNames))
   team.value=season.entries[id]??''
   team.disabled=!box.checked
   box.onchange=team.onchange=()=>{
    let next=api.command(season,'withdraw',{id})
    if(box.checked)next=api.command(next,'register_race',{id,team:team.value,consent:true})
    save(next)
   }
   row.append(label,team);list.append(row)
  }
  list.scrollTop=top
  el('Rain').checked=season.rain
  for(const id of ['Rain','All','None'])el(id).disabled=!event
  el('Start').disabled=!event||count<2||season.rain
  el('Save').disabled=!week
  const rank=api.standings(season)
  el('Rank').textContent=rank.teams.map(([t,v])=>teamNames[t]+' '+v).join(' · ')+
   (week?'\n'+rank.individual.map(([id,n],i)=>(i+1)+'. '+runnerName(id)+'　'+n).join('\n'):'Очки появятся после первого старта.')
  const archive=el('Archive')
  archive.replaceChildren()
  for(const [i,opts] of (season.replays??[]).entries()){
   const btn=document.createElement('button')
   btn.className='btn tiny'
   btn.textContent='↻ '+season.history[i].title
   btn.onclick=()=>{runRace({...opts,mode:'cup'});$('.track-card').scrollIntoView({block:'start'})}
   archive.append(btn)
  }
  el('Store').textContent=persistent?'Сезон сохраняется в этом браузере.':'Сохранение недоступно. Не закрывайте вкладку.'
  athlete()
 }
 function act(k,fn){el(k).onclick=()=>{note('');try{fn()}catch(e){note(e.message)}}}
 act('All',()=>{
  let next=season
  for(const id of resolveIds())if(api.eligible(next).includes(id)&&!Object.hasOwn(next.entries,id))
   next=api.command(next,'register_race',{id,consent:true})
  save(next)
 })
 act('None',()=>save({...season,entries:{}}))
 act('Train',()=>save(api.command(season,'choose_training',{id:el('Who').value,action:el('Action').value,consent:true})))
 act('Learn',()=>save(api.command(season,'unlock_skill',{id:el('Who').value,skill:el('Skill').value,consent:true})))
 act('Rain',()=>save(api.command(season,'weather',{rain:el('Rain').checked})))
 act('Start',()=>{
  const {state:next,options,fact}=api.command(season,'simulate_race',{round:season.history.length})
  if(!runRace({...options,mode:'cup'}))throw Error('Не удалось запустить трансляцию')
  save(next)
  note(fact.title+' · результат записан. Повтор не меняет очки.')
  $('.track-card').scrollIntoView({block:'start'})
 })
 act('Save',()=>{
  const link=document.createElement('a')
  link.download='shiokaze-results.json'
  link.href=URL.createObjectURL(new Blob([JSON.stringify(season.history,null,2)],{type:'application/json'}))
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
 })
 act('Reset',()=>{if(confirm('Начать новый сезон с seed из настроек? Текущий зачёт будет заменён.'))save(api.fresh(readSeed()))})
 renderCup()
}