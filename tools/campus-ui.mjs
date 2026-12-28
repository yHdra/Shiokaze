// Optional small addition to the native DM composer. No new endpoints.
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {root} from './trainers.mjs'

const read=f=>fs.readFileSync(f,'utf8')
const patches=[
 ['import { useChatActions }', 'import { MeetingPanel } from "./shiokaze-meeting";\nimport { useSimNow } from "@/hooks/use-clock";\nimport { useChatActions }'],
 ['const { refreshChats } = useChatActions();','const { refreshChats, send, commitSentMessage } = useChatActions();\n  const simTime = useSimNow();'],
 ['          <ReplyBox', '          <>\n          {chat.type === "direct" && !chat.draft && canPlay && self === player.id && other && !history.isLoading && !history.error && (\n            <MeetingPanel key={self+":"+chat.id} self={self} peer={other} now={simTime} messages={history.messages}\n              send={async (text, request) => {\n                const result = await send(chat, text, request);\n                commitSentMessage(result.chatId, result.message);\n                return result.message;\n              }} />\n          )}\n          <ReplyBox'],
 ['className="mx-auto max-w-3xl"\n          />','className="mx-auto max-w-3xl"\n          />\n          </>']
]
export function panel(){
 const dir=path.join(root,'world/shiokaze/shared/wiki/concepts')
 const entries=[]
 for(const f of fs.readdirSync(dir).filter(n=>n.endsWith('.md'))){
  const md=read(path.join(dir,f)),id=md.match(/^place_id: "([^"]+)"/m)?.[1]
  if(id)entries.push([id,md.match(/^name: "([^"]+)"/m)[1]])
 }
 entries.sort((a,b)=>a[1].localeCompare(b[1],'ru'))
 if(entries.length!==28||new Set(entries.map(e=>e[1])).size!==entries.length)throw Error('Проверьте карту Shiokaze')
 const cast=JSON.parse(read(path.join(root,'data/characters.json'))).map(c=>c.id)
 return read(path.join(root,'tools/campus/meeting-panel.tsx')).replace('/*PLACES*/{}',JSON.stringify(Object.fromEntries(entries))).replace('/*CAST*/[]',JSON.stringify(cast))
}
export function web(op,engine){
 const src=path.resolve(engine,'apps/web'),dir=path.join(src,'features/chats')
 const entry=path.join(dir,'conversation.tsx'),component=path.join(dir,'shiokaze-meeting.tsx')
 const before=read(entry),installed=before.includes('from "./shiokaze-meeting"'),code=panel()
 if(installed!==fs.existsSync(component)||installed&&read(component)!==code)throw Error('Сохраните локальные изменения компонента встреч.')
 const remove=op==='restore'
 if(remove&&!installed)throw Error('Панель не установлена')
 const nl=before.includes('\r\n')?'\r\n':'\n'
 let after=before
 if(!installed||remove)for(const patch of patches){
  const [a,b]=(remove?[...patch].reverse():patch).map(t=>t.replaceAll('\n',nl))
  if(after.split(a).length!==2)throw Error('Неизвестная версия conversation.tsx. Установка остановлена.')
  after=after.replace(a,b)
 }
 if(!remove){
  const adapter=path.resolve(engine,'apps/kazusa/plugins/kazusa/src/shiokaze.ts')
  if(!fs.existsSync(adapter)||!read(adapter).includes('bindings.attach=life.attach'))throw Error('Сначала установите кампус 1.2.1.')
  const ts=createRequire(path.resolve(engine,'package.json'))('typescript')
  const config=path.join(src,'tsconfig.json')
  const parsed=ts.parseJsonConfigFileContent(ts.readConfigFile(config,ts.sys.readFile).config,ts.sys,src)
  const host=ts.createCompilerHost(parsed.options)
  const readFile=host.readFile.bind(host),exists=host.fileExists.bind(host)
  const overlays=new Map([[entry,after],[component,code]])
  host.fileExists=f=>overlays.has(path.resolve(f))||exists(f)
  host.readFile=f=>overlays.get(path.resolve(f))??readFile(f)
  const program=ts.createProgram([entry,component],parsed.options,host)
  for(const [f,s] of overlays){
   const node=program.getSourceFile(f)
   if(node?.text!==s)throw Error('Не удалось проверить '+f)
   const errors=[...program.getSyntacticDiagnostics(node),...program.getSemanticDiagnostics(node)]
   if(errors.length)throw Error(ts.formatDiagnostics(errors,host))
  }
 }
 if(op==='check'||installed&&!remove)return
 const tmp=entry+'.shiokaze-tmp'
 fs.writeFileSync(tmp,after,{flag:'wx'})
 let made=false
 try{
  if(!remove){fs.writeFileSync(component,code,{flag:'wx'});made=true}
  fs.renameSync(tmp,entry)
 }catch(e){
  if(made)fs.unlinkSync(component)
  if(fs.existsSync(tmp))fs.unlinkSync(tmp)
  throw e
 }
 if(remove)fs.unlinkSync(component)
}
if(import.meta.main){
 const [op,engine]=process.argv.slice(2)
 if(!engine||!['check','install','restore'].includes(op))throw Error('check|install|restore <Kazusa>')
 web(op,engine)
 console.log('Shiokaze DM · '+op+' OK')
}
