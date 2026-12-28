import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {readProfile,root} from './trainers.mjs'
import {setup} from './setup-world.mjs'

const engine=path.resolve(process.argv[2]),dir=path.resolve(process.argv[3]||path.join(root,'.local'))
fs.mkdirSync(dir,{recursive:true})
const load=f=>import(pathToFileURL(path.resolve(engine,'apps/kazusa/plugins/kazusa/src/'+f+'.ts')).href)
const {loadWorld,lintMap}=await load('location/world')
const {WorldModel}=await load('memory/knowledge')
const {lintWorld,lintPersonal}=await load('memory/lint')
const {parsePage}=await load('memory/page')
function pages(d) {
 return fs.readdirSync(d,{recursive:true}).filter(f=>f.endsWith('.md')).map(f=>parsePage(fs.readFileSync(path.join(d,f),'utf8'),f.replaceAll('\\','/')))
}
for(const play of [undefined,'trainer_aki']){
 const app=fs.mkdtempSync(path.join(dir,'check-')),world=path.join(app,'world'),wiki=path.join(world,'shared/wiki')
 fs.copyFileSync(path.join(engine,'apps/kazusa/base.json'),path.join(app,'base.json'))
 const players=new Map()
 if(play) players.set(play,readProfile(path.join(root,'data/trainer.example.json')))
 const opt=await setup(engine,app,path.join(app,'source'),players,play)
 const cfg=JSON.parse(fs.readFileSync(path.join(world,'openclaw.json'))).plugins.entries.kazusa.config
 assert.equal(cfg.user.defaultCharacter,play)
 assert.equal(cfg.clock.speed,0)
 assert.deepEqual(cfg.stage.cast,[...opt.defaultCast,...players.keys()])
 const map=loadWorld(wiki)
 assert.equal(map.homes.size,26+players.size)
 assert.deepEqual(lintMap(wiki),[])
 const model=new WorldModel(pages(wiki))
 const results=[...lintWorld(model),...opt.characters.flatMap(({id})=>lintPersonal(id,pages(path.join(world,'workspaces',id,'wiki')),model))]
 console.log(play||'observer',map.homes.size,'homes, diagnostics:',results.length,results.slice(0,2))
 assert.deepEqual(results.filter(l=>l.level==='error').slice(0,5),[])
}
