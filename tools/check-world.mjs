import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../',import.meta.url))
const read=f=>fs.readFileSync(path.join(root,f),'utf8')
const chars=JSON.parse(read('data/characters.json')), skills=JSON.parse(read('data/skills.json'))
const W='world/shiokaze/', wiki=W+'shared/wiki/', ws=W+'workspaces/'
const list=d=>fs.readdirSync(path.join(root,d))
const pages=d=>list(d).filter(x=>x.endsWith('.md')).map(x=>x.slice(0,-3))
const ids=chars.map(c=>c.id), places=pages(wiki+'concepts/')
const cast=read('docs/CAST.md')
const errors=[]
function check(ok,msg){if(!ok)errors.push(msg)}
const same=(a,b)=>a.toSorted().join('|')===b.toSorted().join('|')
check(ids.length===26 && new Set(ids).size===26 && same(ids,list(ws)) && same(ids,pages(wiki+'characters/')),'Состав мира')
check(same(chars.filter(c=>c.group==='core').map(c=>c.id),JSON.parse(read(W+'package.json')).kazusa.defaultCharacters),'Стартовая группа')
check(places.length===29 && places.includes('trainers_office'),'Карта')
check(skills.length===36 && new Set(skills.map(s=>s.id)).size===36 && skills.filter(s=>s.type==='unique').length===26,'Навыки')
let relations=0,notes=0,links=0,plans=0
function page(f){
 const s=read(f)
 for(const [,id] of s.matchAll(/\[\[(.*?)\]\]/g)){
  links++
  check(ids.includes(id)||places.includes(id),f+' → '+id)
 }
 return s
}
for(const p of places)page(wiki+'concepts/'+p+'.md')
for(const c of chars){
 const d=ws+c.id+'/',card=page(wiki+'characters/'+c.id+'.md')
 check(card.includes('name: '+JSON.stringify(c.name_ru))&&card.includes('home: "'+c.dorm+'"')&&card.includes('## Inner voice'),c.id+' карточка')
 check(cast.includes(c.name_ru+' | `'+c.id+'`'),c.id+' CAST.md')
 check(c.links.every(x=>ids.includes(x))&&skills.some(s=>s.id===c.uniqueSkill&&s.owner===c.id&&s.type==='unique'),c.id+' связи или навык')
 check(fs.statSync(path.join(root,d,'avatar.png')).size>0 && list(d+'stickers').length,c.id+' арт')
 for(const kind of ['characters','concepts']){
  const dir=d+'wiki/'+kind+'/'
  for(const id of pages(dir)){
   check((kind==='characters'?ids:places).includes(id),dir+id)
   page(dir+id+'.md')
   if(kind==='characters')relations++
   else notes++
  }
 }
 const plan=page(d+'MEMORY.md').split('## Plans')[1]||''
 check(plan.includes('- **'),c.id+' планы')
 if(c.group==='core')check(plan.includes('6 апреля 2026')&&plan.includes('07:00'),c.id+' старт')
 let last=0
 for(const [,h,m,h2,m2] of plan.matchAll(/^- \*\*(\d\d):(\d\d)(?:[–-](\d\d):(\d\d))?/gm)){
  const a=h*60+Number(m),b=h2?h2*60+Number(m2):a
  check(a>=last&&b>=a&&b<1440&&m<60&&(!m2||m2<60),c.id+' '+h+':'+m)
  last=b
  plans++
 }
}
check(relations===140&&notes===168,'Количество личных страниц')
console.log({relations,notes,links,plans})
if(errors.length){console.error(errors.join('\n'));process.exitCode=1}
else console.log('OK · Shiokaze')
