import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {root} from './trainers.mjs'

const template=path.join(root,'world/shiokaze')
const manifest=JSON.parse(fs.readFileSync(path.join(root,'data/personas-1.3.json'),'utf8'))
const hash=bytes=>createHash('sha256').update(bytes.toString('utf8').replaceAll('\r\n','\n')).digest('hex')

function checked(base,rel){
  let file=base
  for(const part of rel.split('/')){
    if(!/^[a-zA-Z0-9_-]+(?:\.md)?$/.test(part))throw Error('Недопустимый путь')
    file=path.join(file,part)
    if(fs.lstatSync(file,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Ссылка в пути '+rel)
  }
  return file
}

export function upgrade(folder,apply=false){
  const world=fs.realpathSync(folder)
  const pending=[],skipped=[]
  let current=0
  for(const [rel,versions] of Object.entries(manifest)){
    const after=versions.at(-1)
    const file=checked(world,rel)
    if(!fs.existsSync(file)){skipped.push(rel);continue}
    const old=fs.readFileSync(file)
    const actual=hash(old)
    if(actual===after){current++;continue}
    if(!versions.includes(actual)){skipped.push(rel);continue}
    const next=fs.readFileSync(checked(template,rel))
    if(hash(next)!==after)throw Error('Изменён шаблон 1.4: '+rel)
    pending.push({file,rel,old,next})
  }
  const result={pending:pending.length,current,skipped}
  if(!apply||!pending.length)return result
  const backup=fs.mkdtempSync(path.join(path.dirname(world),'.shiokaze-1.4-backup-'))
  console.log('Резервная копия исходных файлов:',backup)
  for(const {old,rel} of pending){
    const target=path.join(backup,rel)
    fs.mkdirSync(path.dirname(target),{recursive:true})
    fs.writeFileSync(target,old,{flag:'wx'})
  }
  for(const {file,rel,old,next} of pending){
    const tmp=file+'.shiokaze-'+process.pid
    fs.writeFileSync(tmp,next,{flag:'wx'})
    try{
      if(!fs.readFileSync(file).equals(old))throw Error('Файл изменился во время обновления: '+rel)
      fs.renameSync(tmp,file)
    }finally{fs.rmSync(tmp,{force:true})}
  }
  return {...result,backup}
}

if(import.meta.main){
  const folder=process.argv[2]||path.join(root,'Kazusa/apps/kazusa/world')
  const apply=process.argv[3]==='--apply'
  const result=upgrade(folder,apply)
  console.log(apply?'Обновлено':'Можно обновить',result.pending,'· Уже обновлено',result.current,'· Пропущено',result.skipped.length)
  for(const rel of result.skipped)console.log('Изменён или отсутствует:',rel)
}
