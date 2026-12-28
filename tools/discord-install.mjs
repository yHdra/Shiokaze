import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {root} from './trainers.mjs'
import {discordPolicy} from './discord-policy.ts'
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n')
export function roster(){
 const casts=JSON.parse(read(path.join(root,'data/characters.json')))
 return Object.fromEntries(casts.map(c=>{
  const dir=path.join(root,'world/shiokaze/workspaces',c.id,'stickers')
  const stickers=fs.readdirSync(dir).filter(f=>f.endsWith('.png')||(f.startsWith('gif-')&&f.endsWith('.gif'))).map(f=>createHash('sha256').update(fs.readFileSync(path.join(dir,f))).digest('hex'))
  return [c.id,{name:c.name_ru,stickers}]
 }))
}
export function generate(engine){
 const base=path.resolve(engine,'apps/kazusa/plugins/kazusa/src/bridges')
 const discord=path.join(base,'discord.ts'),bridge=path.join(base,'bridge.ts')
 const a=read(discord),b=read(bridge)
 const from=a.indexOf('  const webhooks = new Map'),start=a.indexOf('      let refusal: string | undefined;'),end=a.indexOf('    },\n    async post(channelId, line)')
 if(!b.includes('const link = this.links.get(delivery.chatId);')||!b.includes('const linked = await this.deps.personOf(line.author.id);'))throw Error('Не найдены фильтры групп')
 if(from<0||start<from||end<start||!b.includes('await transport.post(link.channelId, line);')||!b.includes('export interface OutgoingLine {'))throw Error('Несовместимая версия Kazusa или адаптер уже установлен')
 const adapter=read(path.join(root,'tools/discord-adapter.txt')).replace('/*CONNECTION*/',a.slice(start,end)).replace('__ROSTER__',JSON.stringify(roster()))
 const prefix=a.slice(0,from).replace('GatewayIntentBits.MessageContent |\n  GatewayIntentBits.DirectMessages','GatewayIntentBits.MessageContent')
 if(prefix.includes('GatewayIntentBits.DirectMessages'))throw Error('Неизвестный набор intents')
 const policy=read(path.join(root,'tools/discord-policy.ts'))
 return new Map([[discord,"import {readFileSync} from 'node:fs'\n"+policy+'\n'+prefix+adapter],
 [bridge,b.replace('const link = this.links.get(delivery.chatId);',`if(!delivery.chatId.startsWith("group:"))return;
    const link = this.links.get(delivery.chatId);`).replace('const linked = await this.deps.personOf(line.author.id);',`if(!chatId.startsWith("group:"))return;
    const linked = await this.deps.personOf(line.author.id);`).replace('export interface OutgoingLine {','export interface OutgoingLine {\n  readonly shiokazeId?: string;').replace('await transport.post(link.channelId, line);','await transport.post(link.channelId, {...line,shiokazeId:delivery.sender});')]])
}
function typecheck(engine,files){
 const ts=createRequire(path.resolve(engine,'package.json'))('typescript')
 const cfg=path.resolve(engine,'apps/kazusa/plugins/kazusa/tsconfig.json')
 const parsed=ts.parseJsonConfigFileContent(ts.readConfigFile(cfg,ts.sys.readFile).config,ts.sys,path.dirname(cfg))
 const host=ts.createCompilerHost(parsed.options)
 const readOriginal=host.readFile.bind(host)
 host.readFile=f=>files.get(path.resolve(f))??readOriginal(f)
 const program=ts.createProgram([...files.keys()],parsed.options,host)
 for(const [file,source] of files){
  const node=program.getSourceFile(file)
  if(node?.text!==source)throw Error('Не проверена подстановка '+file)
  const errors=[...program.getSyntacticDiagnostics(node),...program.getSemanticDiagnostics(node)]
  if(errors.length)throw Error(ts.formatDiagnostics(errors,host))
 }
}
if(import.meta.main){
 const [op,dir]=process.argv.slice(2)
 if(op==='config'){
  discordPolicy(JSON.parse(read(dir).replace(/^\uFEFF/,'')),roster())
  console.log('Конфигурация прочитана')
 }else{
  if(!dir||!['check','install','restore'].includes(op))throw Error('check|install|restore <Kazusa> или config <json>')
  const folder=path.resolve(dir,'apps/kazusa/plugins/kazusa/src/bridges')
  const files=['discord.ts','bridge.ts'].map(f=>path.join(folder,f))
  const backup=f=>f+'.shiokaze-original'
  if(op==='restore'){
   for(const f of files)if(!fs.existsSync(backup(f))||!read(f).includes('shiokazeId'))throw Error('Не найдена установленная версия')
   for(const f of files)fs.renameSync(backup(f),f)
  }else{
   const patch=generate(dir)
   typecheck(dir,patch)
   if(op==='install'){
    for(const f of files)if(fs.existsSync(backup(f)))throw Error('Уже есть резервная копия')
    for(const f of files)fs.copyFileSync(f,backup(f),fs.constants.COPYFILE_EXCL)
    try{for(const [f,s] of patch)fs.writeFileSync(f,s)}
    catch(e){for(const f of files)fs.copyFileSync(backup(f),f);throw e}
   }
  }
  console.log('Shiokaze Discord · '+op+' OK')
 }
}
