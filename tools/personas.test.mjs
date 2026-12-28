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
  assert.equal(Object.keys(manifest).length,104)
  for(const rel of Object.keys(manifest)){
    assert.match(rel,/^(shared\/wiki\/characters\/\w+|workspaces\/\w+\/(MEMORY|wiki\/characters\/\w+))\.md$/)
    const target=path.join(folder,rel)
    fs.mkdirSync(path.dirname(target),{recursive:true})
    fs.copyFileSync(path.join(root,'world/shiokaze',rel),target)
  }
  assert.deepEqual(upgrade(folder,true),{pending:0,current:104,skipped:[]})
  const rel='workspaces/rice_shower/MEMORY.md'
  fs.writeFileSync(path.join(folder,rel),'Личная запись')
  assert.deepEqual(upgrade(folder,true),{pending:0,current:103,skipped:[rel]})
  assert.equal(fs.readFileSync(path.join(folder,rel),'utf8'),'Личная запись')
  assert.deepEqual(fs.readdirSync(dir),['world'])
})
