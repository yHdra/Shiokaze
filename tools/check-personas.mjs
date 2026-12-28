import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createRequire,registerHooks} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {root} from './trainers.mjs'

const src=path.resolve(process.argv[2],'apps/kazusa/plugins/kazusa/src')
const engine=path.resolve(process.argv[2])
const local=pathToFileURL(src+path.sep).href
const ts=createRequire(path.join(engine,'package.json'))('typescript')
registerHooks({load(url,ctx,next){
 if(!url.startsWith(local)||!url.endsWith('.ts'))return next(url,ctx)
 const source=ts.transpileModule(fs.readFileSync(fileURLToPath(url),'utf8'),{
  fileName:fileURLToPath(url),compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext}
 }).outputText
 return {format:'module',source,shortCircuit:true}
}})
const load=file=>import(pathToFileURL(path.join(src,file+'.ts')).href)
const {readCharacterFiles}=await load('context-engine/decision-sources')
const {assembleDecisionContext,textTokens}=await load('context-engine/decision-context')
const {readCharacterCard}=await load('characters/card')
const {parsePage}=await load('memory/page')
const {renderEntity}=await load('memory/render')
const world=path.join(root,'world/shiokaze')
const wiki=path.join(world,'shared/wiki')
const cast=JSON.parse(fs.readFileSync(path.join(root,'data/characters.json'),'utf8'))
const unique=new Set()
let count=0,maxSoul=0,maxMemory=0
for(const {id} of cast){
  const home=path.join(world,'workspaces',id)
  const {text,page}=readCharacterCard(wiki,id)
  const inner=page.sections.find(s=>s.title==='Inner voice')
  assert.deepEqual(inner.knownBy,[id])
  assert.match(inner.text,/тренер/iu)
  assert.doesNotMatch(inner.text,/голосов[ыо]|В переписке я/iu)
  const profile=await readCharacterFiles(home,text)
  const {character}=assembleDecisionContext({
    agentId:id,simTime:Date.UTC(2026,3,6,7),sessionsContext:{},characterFiles:profile,
    activeTask:null,incomingBundle:[],pendingQueue:[]
  })
  for(const key of ['identity','soul','memory'])
    assert.ok(character[key]===profile[key],id+' truncated '+key)
  maxSoul=Math.max(maxSoul,textTokens(profile.soul))
  maxMemory=Math.max(maxMemory,textTokens(profile.memory))
  unique.add(profile.memory.split('## Goals')[1].trim().split('\n')[0])
  const dir=path.join(home,'wiki/characters')
  for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.md'))){
    const target=path.basename(file,'.md')
    const personal=parsePage(fs.readFileSync(path.join(dir,file),'utf8'),'characters/'+file)
    const entity={id:target,world:readCharacterCard(wiki,target).page,history:[],knowledge:{depth:'intimate'}}
    const outside=renderEntity(entity,id=>id)
    const inside=renderEntity({...entity,personal},id=>id)
    assert.ok(!inside.includes('Inner voice:')&&!outside.includes('Inner voice:'))
    assert.ok(personal.openThreads.length>0)
    const thread=personal.openThreads[0].replace(/\[\[([^\]]+)\]\]/g,'$1')
    assert.ok(inside.includes(thread)&&!outside.includes(thread),id+'/'+file)
    count++
  }
}
assert.equal(unique.size,26)
console.log({cast:cast.length,privatePages:count,maxSoul,maxMemory})
