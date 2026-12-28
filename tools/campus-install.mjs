import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {root} from './trainers.mjs'
const read=f=>fs.readFileSync(f,'utf8')
const source=f=>read(path.join(root,'tools/campus',f))
const host=engine=>path.resolve(engine,'apps/kazusa/plugins/kazusa/src')
const tag="import {campusExtensions,campusStage,humanTrainer} from './shiokaze.ts'"
const insert='        ...campusExtensions(api,clock,stage,location,()=>({tasks:taskman.store,perception,messaging}),meetingBindings),'
const stageMark='const stage = registerStage(api);'
const stagePatch='const baseStage = registerStage(api);\n    const stage = campusStage(api,baseStage);'
const patches=[
 [stageMark,stagePatch],
 ['const taskman = registerTaskman(api,', 'const meetingBindings:{attach?:(m:ReturnType<typeof registerMessaging>)=>void}={};\n    const taskman = registerTaskman(api,'],
 ['messagingRef.current = messaging;', 'messagingRef.current = messaging;\n    meetingBindings.attach?.(messaging);'],
 ['agentId === systemConsole.agent() || (await stage.isOnstage(agentId)),',
  'agentId === systemConsole.agent() || (!(stage!==baseStage && humanTrainer(agentId)) && await stage.isOnstage(agentId)),'],
 ['idleWake: (id) => perception.idleWake(id),',
  'idleWake: (id) => stage!==baseStage && humanTrainer(id) ? Promise.resolve() : perception.idleWake(id),'],
 ['lookBack: (id, lines) => memory.sleep.lookBack(id, lines),',
  'lookBack: (id, lines) => stage!==baseStage && humanTrainer(id) ? Promise.resolve() : memory.sleep.lookBack(id, lines),']
]
const mark='        desires.taskExtension,'
export function generate(engine){
 const dir=host(engine),entry=path.join(dir,'index.ts')
 const original=read(entry)
 if(!original.includes(mark)||!original.includes('const taskman = registerTaskman(api,'))throw Error('Несовместимая версия Kazusa')
 if(!original.includes(tag)&&(patches.some(([a])=>original.split(a).length!==2)||original.includes('...campusExtensions(')))throw Error('Проверьте версию Kazusa. Старый модуль кампуса сначала отключите через restore из прежней сборки.')
 if(original.includes(tag)&&!original.includes(insert))throw Error('Сначала снимите 1.2 с помощью restore из архива 1.2.')
 const files=new Map()
 const chars=read(path.join(root,'data/characters.json'))
 const skills=read(path.join(root,'data/skills.json'))
 const runtime=[read(path.join(root,'tools/race-core.mjs')),read(path.join(root,'tools/season.mjs')),source('plans.mjs'),source('life.mjs').replace("import {sharedPlans} from './plans.mjs'",""),
 'const data={characters:'+chars+',skills:'+skills+'}',
 'const cup=seasonAPI(data,{simulateRace,applyTraining,STATS,DEFAULT_COMMON_SKILLS})',
 'export function campus(host){return createLife(host,cup,data)}'].join('\n')
 files.set(path.join(dir,'shiokaze-runtime.mjs'),runtime)
 files.set(path.join(dir,'shiokaze-runtime.d.mts'),source('runtime.d.mts'))
 files.set(path.join(dir,'shiokaze.ts'),source('adapter.ts'))
 files.set(entry,original.includes(tag)?original:tag+'\n'+patches.reduce((s,[a,b])=>s.replace(a,b),original.replace(mark,insert+'\n'+mark)))
 return files
}
export async function verify(engine,files=generate(engine)){
 const require=createRequire(path.resolve(engine,'package.json'))
 const ts=require('typescript')
 const cfg=path.resolve(engine,'apps/kazusa/plugins/kazusa/tsconfig.json')
 const parsed=ts.parseJsonConfigFileContent(ts.readConfigFile(cfg,ts.sys.readFile).config,ts.sys,path.dirname(cfg))
 const compiler=ts.createCompilerHost(parsed.options)
 const readOld=compiler.readFile.bind(compiler),exists=compiler.fileExists.bind(compiler)
 compiler.fileExists=f=>files.has(path.resolve(f))||exists(f)
 compiler.readFile=f=>files.get(path.resolve(f))??readOld(f)
 const entry=path.join(host(engine),'index.ts')
 const program=ts.createProgram([entry],parsed.options,compiler)
 for(const [f,s] of files){
  if(f.endsWith('.mjs'))continue
  const node=program.getSourceFile(f)
  if(node?.text!==s)throw Error('Не загружен модуль '+f)
  const errors=[...program.getSyntacticDiagnostics(node),...program.getSemanticDiagnostics(node)]
  if(errors.length)throw Error(ts.formatDiagnostics(errors,compiler))
 }
 const result=await require('esbuild').build({entryPoints:[entry],bundle:true,format:'esm',target:'node24',platform:'node',write:false,external:['openclaw','openclaw/*','sharp'],plugins:[{
  name:'preview',setup(b){
    b.onResolve({filter:/^\.\/shiokaze(-runtime)?\.(mjs|ts)$/},args=>({path:path.resolve(args.resolveDir,args.path)}))
    b.onLoad({filter:/.*/},args=>files.has(args.path)?{contents:files.get(args.path),loader:args.path.endsWith('.ts')?'ts':'js'}:undefined)
  }
 }]})
 if(!result.outputFiles[0].text.includes('shiokaze-campus'))throw Error('Модуль отсутствует в сборке')
}
export async function install(engine){
 const files=generate(engine)
 await verify(engine,files)
 const entry=path.join(host(engine),'index.ts')
 if(read(entry).includes(tag)){
  if([...files].every(([f,s])=>fs.existsSync(f)&&read(f)===s))return
  throw Error('Установлена другая версия. Сначала выполните restore.')
 }
 const created=[]
 try{
  for(const [f,s] of files){
   if(f===entry)continue
   fs.writeFileSync(f,s,{flag:'wx'})
   created.push(f)
  }
  fs.writeFileSync(entry+'.shiokaze-tmp',files.get(entry),{flag:'wx'})
  fs.renameSync(entry+'.shiokaze-tmp',entry)
 }catch(error){for(const f of created)fs.unlinkSync(f);throw error}
}
function restore(engine){
 const files=generate(engine),entry=path.join(host(engine),'index.ts')
 if(!read(entry).includes(tag)||!read(entry).includes(insert))throw Error('Модуль не установлен')
 for(const [f,s] of files)if(read(f)!==s)throw Error('Файл изменён, сохраните правки: '+f)
 const original=patches.reduce((s,[a,b])=>s.replace(b,a),read(entry).replace(tag+'\n','').replace(insert+'\n',''))
 fs.writeFileSync(entry+'.shiokaze-tmp',original,{flag:'wx'})
 fs.renameSync(entry+'.shiokaze-tmp',entry)
 for(const f of files.keys())if(f!==entry)fs.unlinkSync(f)
}
if(import.meta.main){
 const [op,engine]=process.argv.slice(2)
 if(!engine)throw Error('check|install|restore <Kazusa>')
 if(op==='check')await verify(engine)
 else if(op==='install')await install(engine)
 else if(op==='restore')restore(engine)
 else throw Error('Неизвестный режим')
 console.log('Shiokaze campus · '+op+' OK')
}
