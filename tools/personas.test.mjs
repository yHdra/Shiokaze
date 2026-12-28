import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {root} from './trainers.mjs'
import {upgrade} from './upgrade-personas.mjs'

test('1.3 · полная поставка, повторный запуск и защита изменённых файлов',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shiokaze-portraits-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const folder=path.join(dir,'world')
  const manifest=JSON.parse(fs.readFileSync(path.join(root,'data/personas-1.3.json'),'utf8'))
  assert.equal(Object.keys(manifest).length,121)
  for(const rel of Object.keys(manifest)){
    assert.match(rel,/^(shared\/skills\/(kazusa-tools|shiokaze-life)\/SKILL|shared\/wiki\/(characters|concepts)\/\w+|workspaces\/\w+\/(MEMORY|wiki\/(characters|concepts)\/\w+))\.md$/)
    const target=path.join(folder,rel)
    fs.mkdirSync(path.dirname(target),{recursive:true})
    fs.copyFileSync(path.join(root,'world/shiokaze',rel),target)
  }
  assert.deepEqual(upgrade(folder,true),{pending:0,current:121,skipped:[]})
  const rel='workspaces/rice_shower/MEMORY.md'
  fs.writeFileSync(path.join(folder,rel),'Личная запись')
  assert.deepEqual(upgrade(folder,true),{pending:0,current:120,skipped:[rel]})
  assert.equal(fs.readFileSync(path.join(folder,rel),'utf8'),'Личная запись')
  assert.deepEqual(fs.readdirSync(dir),['world'])
})

test('1.3.1 · календарь Кубка и разные занятия после уроков',()=>{
  const read=f=>fs.readFileSync(path.join(root,'world/shiokaze',f),'utf8')
  const ids=JSON.parse(read('package.json')).kazusa.defaultCharacters
  const hall=read('shared/wiki/concepts/hall.md')
  for(const name of ['Весенний спринт','Кубок грунта','Длинный поворот','Миля ветра'])assert.ok(hall.includes(name))
  const plans=ids.map(id=>read('workspaces/'+id+'/MEMORY.md').split('## Plans')[1])
  assert.equal(plans.filter(p=>p.includes('12:15')).length,2)
  for(const {id} of JSON.parse(fs.readFileSync(path.join(root,'data/characters.json'),'utf8')))
    assert.doesNotMatch(read('workspaces/'+id+'/MEMORY.md'),/Мил. ветра|Я записалась на/)
})
