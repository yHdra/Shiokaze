import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import {build,loadPlayers,root} from './trainers.mjs'

export async function setup(engine,app,source,players,play) {
  const world=path.join(app,'world')
  if(fs.existsSync(world)) throw Error('Каталог world уже есть. Используйте чистую установку Kazusa.')
  const load=f=>import(pathToFileURL(path.resolve(engine,f)).href)
  const {createSetup}=await load('apps/web/lib/setup/setup.ts')
  const {isClone}=await load('apps/kazusa/plugins/kazusa/src/world/repo.ts')
  fs.accessSync(path.join(app,'base.json'))
  build(source,players,play)
  const git=(...args)=>execFileSync('git',['-c','core.autocrlf=false','-C',source,...args],{stdio:'pipe'})
  git('init','-b','main')
  git('add','.gitignore','package.json','README.md','cover.png','shared','workspaces')
  git('-c','user.name=Shiokaze','-c','user.email=local@shiokaze.invalid','commit','-m','Local Shiokaze template')
  fs.mkdirSync(world)
  git('clone','--no-local',source,world)
  if(!isClone(world)) throw Error('Kazusa не распознала локальный клон')
  for(const id of players.keys()) for(const kind of ['characters','concepts'])
    fs.mkdirSync(path.join(world,'workspaces',id,'wiki',kind),{recursive:true})
  const api=createSetup(app,{saved:async()=>[]},{list:async()=>[{id:'shiokaze'}],download:async()=>{}})
  const opt=await api.prepare('shiokaze')
  if(opt.defaultCast.length!==8 || opt.characters.length!==26+players.size ||
    opt.defaultUserCharacter!==play || [...players].some(([id,p])=>!opt.characters.some(c=>c.id===id&&c.name===p.name)))
    throw Error('Состав Kazusa отличается от шаблона')
  await api.apply({world:'shiokaze',cast:opt.defaultCast,play,startAt:'2026-04-06T07:00'})
  return opt
}
if(import.meta.main) {
  const [dir,play]=process.argv.slice(2)
  if(!dir)throw Error('Укажите корень Kazusa')
  const engine=path.resolve(dir), local=path.join(root,'.local')
  fs.mkdirSync(local,{recursive:true})
  const players=loadPlayers(path.join(local,'players'))
  const source=path.join(fs.mkdtempSync(path.join(local,'origin-')),'world')
  const app=path.join(engine,'apps/kazusa')
  if(fs.existsSync(path.join(app,'world')))throw Error('Для новой игры нужна чистая копия Kazusa')
  if(play&&!players.has(play))throw Error('Неизвестный тренер')
  const {install}=await import('./campus-install.mjs')
  await install(engine)
  const opt=await setup(engine,app,source,players,play)
  console.log('Готово. Персонажей:',opt.characters.length,'Роль:',play||'наблюдатель','Источник:',source)
}
