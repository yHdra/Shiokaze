import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {profile,loadPlayers,build,root} from './trainers.mjs'
import {setup} from './setup-world.mjs'
const p={name:'Мира',description:'Синий свитер'}
function tmp(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shiokaze-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 return dir
}
test('Профиль требует два поля, отклоняет подмену роли и разметку',()=>{
 assert.deepEqual(profile({...p,speech:'Тихо',personality:'Спокойно'}),p)
 for(const x of [{name:''},{description:''},{role:'owner'},{name:'Спешл Уик'},{name:'Special Week'},{description:'[[hall]]'},{team:'a\n---'},{speech:'x'.repeat(121)},{avatar:'../foo'}])
   assert.throws(()=>profile({...p,...x}))
})
test('Имена уникальны, ID задаёт оператор',t=>{
 const dir=tmp(t)
 const save=(file,v)=>fs.writeFileSync(path.join(dir,file),JSON.stringify(v))
 save('mi.json',p)
 save('lo.json',{...p,name:'МИРА'})
 assert.throws(()=>loadPlayers(dir),/Повтор/)
 save('lo.json',{...p,name:'Лора'})
 save('wrong-id.json',p)
 assert.throws(()=>loadPlayers(dir),/имя файла/)
})
test('Два тренера, один игрок на старте, без записи в память героинь',t=>{
 const dir=tmp(t),out=path.join(dir,'world')
 for(const [key,name] of [['mi','Мира'],['lo','Лора']])
  fs.writeFileSync(path.join(dir,key+'.json'),JSON.stringify({...p,name}))
 const players=loadPlayers(dir)
 assert.throws(()=>build(out,players,'oguri_cap'))
 build(out,players,'trainer_mi')
 const cfg=JSON.parse(fs.readFileSync(path.join(out,'package.json'))).kazusa
 assert.equal(cfg.defaultUserCharacter,'trainer_mi')
 assert.equal(cfg.defaultCharacters.length,8)
 assert.equal(fs.readFileSync(path.join(out,'workspaces/trainer_mi/MEMORY.md'),'utf8').trim(),'# Мира')
 assert.doesNotMatch(fs.readFileSync(path.join(out,'shared/wiki/characters/trainer_mi.md'),'utf8'),/Inner voice/)
 assert.equal(fs.readdirSync(path.join(out,'workspaces')).length,28)
 assert.ok(fs.existsSync(path.join(out,'shared/wiki/characters/trainer_lo.md')))
 for(const id of cfg.defaultCharacters){
  const mem='workspaces/'+id+'/MEMORY.md'
  assert.deepEqual(fs.readFileSync(path.join(out,mem)),fs.readFileSync(path.join(root,'world/shiokaze',mem)))
  assert.ok(!fs.existsSync(path.join(out,'workspaces',id,'wiki/characters/trainer_mi.md')))
 }
 assert.throws(()=>build(out,players),/EEXIST/)
})
test('Существующий мир неприкосновенен',async t=>{
 const app=tmp(t)
 fs.mkdirSync(path.join(app,'world'))
 await assert.rejects(setup('',app,'',new Map()),/уже есть/)
})
