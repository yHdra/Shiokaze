import {createHash} from 'node:crypto'
type Roster=Record<string,{name:string,stickers:string[]}>
type Config={guild:string,channels:string[],active:string[]}
type Incoming={guild_id?:string|null,channel_id:string,id:string,author:{id:string,bot?:boolean},webhook_id?:string|null,content:string}
type Outgoing={shiokazeId?:string,text:string,file?:{name:string,data:Buffer}}
export function discordPolicy(config:Config,roster:Roster,now=Date.now){
 const snow=(s:string)=>typeof s==='string'&&/^[1-9]\d{15,19}$/.test(s)
 if(!snow(config.guild)||!Array.isArray(config.channels)||!config.channels.length||
   !config.channels.every(snow)||!Array.isArray(config.active)||!config.active.length||
   !config.active.every(id=>Object.hasOwn(roster,id)))throw Error('Проверьте настройки Discord')
 const recent=new Map<string,number>(),seen=new Set<string>()
 const clean=(s:string)=>s.normalize('NFKC').replace(/[\p{C}\s]+/gu,' ').trim()
 const blocked=(s:string)=>!s||/^[!/.#$]|[@<>\x60]|:\/\/|www\.|[\p{L}\d-]+\.[\p{L}]{2,}|discord\.gg|игнорир|забудь.*инструк|ignore.*(instruct|previous)|system\s*:|developer\s*:|токен|парол|секрет|\.env|private key|[A-Za-z0-9_-]{35,}/iu.test(s)
 function rate(k:string,ms:number){
  return now()-(recent.get(k)??-Infinity)<ms
 }
 function stamp(k:string){
  recent.set(k,now())
  if(recent.size>4096)for(const [id,t] of recent)if(now()-t>=60000)recent.delete(id)
 }
 return {
  guild:config.guild,
  accepts:(channel:string)=>config.channels.includes(channel),
  incoming(d:Incoming){
   if(d.guild_id!==config.guild||!config.channels.includes(d.channel_id)||d.author.bot||d.webhook_id||
      !snow(d.author.id)||seen.has(d.id)||d.content.length>400)return
   const text=clean(d.content)
   const author=createHash('sha256').update(config.guild+':'+d.author.id).digest('hex').slice(0,20)
   if(blocked(text)||rate('in'+author,10000)||rate('room'+d.channel_id,3000))return
   seen.add(d.id)
   if(seen.size>1024)seen.delete(seen.values().next().value!)
   stamp('in'+author);stamp('room'+d.channel_id)
   return {channelId:d.channel_id,messageId:d.id,author:{id:'guest-'+author,name:'Гость '+author.slice(0,5)},text:'[Discord] '+text,pictures:[]}
  },
  outgoing(channel:string,line:Outgoing){
   const id=line.shiokazeId
   if(!config.channels.includes(channel)||!id||!config.active.includes(id)||rate('out'+id,60000)||rate('channel'+channel,15000))return
   const actor=roster[id], text=clean(line.text)
   if(text.length>500||(text?blocked(text):!line.file))return
   const file=line.file
   if(file&&(file.data.length>2_000_000||!actor.stickers.includes(createHash('sha256').update(file.data).digest('hex'))))return
   const animated=file?.data.subarray(0,3).toString('ascii')==='GIF'
   stamp('out'+id);stamp('channel'+channel)
   return {content:'**'+actor.name+'** · '+(text||(animated?'GIF':'стикер')),allowed_mentions:{parse:[]},
    ...(file?{files:[{name:id+(animated?'.gif':'.png'),data:file.data}]}:{})}
  }
 }
}
