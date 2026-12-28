import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

export const root = fileURLToPath(new URL('../',import.meta.url))
const roster = JSON.parse(fs.readFileSync(path.join(root,'data/characters.json'),'utf8'))
const limits = new Map(Object.entries({name:40,description:180,personality:180,preferences:180,team:60,speech:120}))
const fold = s => s.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]/gu,'')
export function profile(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Ожидается объект JSON')
  const result = {}
  for (const [k,v] of Object.entries(input)) {
    if (!limits.has(k) || typeof v !== 'string' || !v.trim() || v.length>limits.get(k) ||
        /[\p{C}\p{Zl}\p{Zp}\[\]<>#`*_{}\\]/u.test(v) || /https?:|www\./i.test(v))
      throw Error('Проверьте поле '+k)
    if (['name','description','team'].includes(k)) result[k]=v.trim()
  }
  if (!result.name || !/^[\p{L}][\p{L}\p{M} .’'-]*$/u.test(result.name) || !result.description)
    throw Error('Нужны имя и описание')
  if (roster.some(c=>[c.id,c.name_ru,c.name_en,c.short].some(n=>n&&fold(n)===fold(result.name))))
    throw Error('Имя уже занято')
  return result
}
export function readProfile(f) {
  if (!fs.lstatSync(f).isFile() || fs.statSync(f).size>8192) throw Error('Нужен файл до 8 КиБ')
  return profile(JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'')))
}
export function loadPlayers(dir) {
  const people=new Map(), names=new Set()
  if (!fs.existsSync(dir)) return people
  for (const file of fs.readdirSync(dir).sort()) {
    if (!/^[a-z][a-z0-9_]{1,23}\.json$/.test(file)) throw Error('Неверное имя файла '+file)
    const p=readProfile(path.join(dir,file))
    if (names.has(fold(p.name))) throw Error('Повтор имени '+p.name)
    names.add(fold(p.name))
    people.set('trainer_'+file.slice(0,-5),p)
  }
  return people
}
export function build(dest,players,play) {
  if (play && !players.has(play)) throw Error('Неизвестный тренер')
  fs.mkdirSync(dest)
  const src=path.join(root,'world/shiokaze')
  for (const part of ['shared','workspaces','cover.png','README.md','package.json'])
    fs.cpSync(path.join(src,part),path.join(dest,part),{recursive:true,filter:f=>{
      if (fs.lstatSync(f).isSymbolicLink()) throw Error('Ссылка в шаблоне '+f)
      return !/^(?:\.|openclaw\.json|node_modules)/.test(path.basename(f))
    }})
  fs.writeFileSync(path.join(dest,'.gitignore'),'/.state/\n/openclaw.json*\n.env*\nnode_modules/\n')
  for (const [id,p] of players) {
    if (!/^trainer_[a-z][a-z0-9_]{1,23}$/.test(id)) throw Error('ID')
    const home=path.join(dest,'workspaces',id)
    for (const kind of ['characters','concepts']) fs.mkdirSync(path.join(home,'wiki',kind),{recursive:true})
    const details=p.team?'Команда — '+p.team:''
    const card=['---','name: '+JSON.stringify(p.name),'summary: '+JSON.stringify('Тренер. '+p.description),
      'in:','  tracen: knows','home: "trainers_office"','---','','# '+p.name,'',
      'Тренер академии [[tracen]]. Рабочее место — [[trainers_office]].','','## Profile','',
      p.description,'',details,''].join('\n')
    fs.writeFileSync(path.join(dest,'shared/wiki/characters',id+'.md'),card,{flag:'wx'})
    fs.writeFileSync(path.join(home,'MEMORY.md'),'# '+p.name+'\n')
  }
  if (play) {
    const file=path.join(dest,'package.json'),pkg=JSON.parse(fs.readFileSync(file))
    pkg.kazusa.defaultUserCharacter=play
    fs.writeFileSync(file,JSON.stringify(pkg,null,2)+'\n')
  }
}
if(import.meta.main) {
  const [cmd,arg]=process.argv.slice(2)
  if(cmd==='check') console.log(readProfile(arg))
  else if(cmd==='build') {
    const dir=path.join(root,'.local')
    fs.mkdirSync(dir,{recursive:true})
    const players=loadPlayers(path.join(dir,'players'))
    const out=fs.mkdtempSync(path.join(dir,'build-'))
    build(path.join(out,'world'),players,arg)
    console.log([...players.keys()],path.join(out,'world'))
  } else throw Error('check <file.json> | build [trainer_id]')
}
