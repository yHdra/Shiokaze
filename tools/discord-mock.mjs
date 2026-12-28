// Offline integration check of the actual generated adapter with a fake Gateway and REST.
import {EventEmitter} from 'node:events'
import vm from 'node:vm'
import {stripTypeScriptTypes} from 'node:module'
import assert from 'node:assert/strict'
import {generate} from './discord-install.mjs'
import {discordPolicy} from './discord-policy.ts'
const src=[...generate(process.argv[2]).values()][0]
const body=src.slice(src.indexOf('  const configPath=process.env.SHIOKAZE_DISCORD_CONFIG'))
const script=stripTypeScriptTypes('function mock(){\n'+body)
const channel='222222222222222222',guild='111111111111111111',messages=[],sent=[]
const gateway=Object.assign(new EventEmitter(),{connect:async()=>gateway.emit('ready'),destroy:async()=>{}})
const client=Object.assign(new EventEmitter(),{api:{
 users:{getCurrent:async()=>({username:'Test'})},
 channels:{get:async()=>({name:'track',type:0,guild_id:guild}),createMessage:async(c,m)=>sent.push([c,m])}
}})
const adapter=vm.runInNewContext(script+'\nmock()',{
 process:{env:{SHIOKAZE_DISCORD_CONFIG:'mock'}},readFileSync:()=>JSON.stringify({channels:[channel],guild,active:['special_week']}),
 discordPolicy,client,gateway,REFUSALS:{},ChannelType:{GuildText:0},GatewayDispatchEvents:{MessageCreate:'message'},
 WebSocketShardEvents:{Ready:'ready',Error:'error',Closed:'closed'}
})
assert.equal((await adapter.start({line:m=>messages.push(m)})).name,'Test')
assert.equal((await adapter.check(channel)).name,'track')
const data={type:0,content:'Привет!',author:{id:'333333333333333333'},guild_id:guild,channel_id:channel,id:'1'}
for(const d of [data,data,{...data,guild_id:'0'},{...data,type:1}])client.emit('message',{data:d})
assert.equal(messages.length,1)
await adapter.post(channel,{shiokazeId:'special_week',text:'Доброе утро!'})
assert.equal(sent.length,1)
assert.ok(sent[0][1].content.includes('Спешл Уик'))
await assert.rejects(adapter.post(channel,{shiokazeId:'trainer_aki',text:'test'}))
await adapter.stop()
assert.equal(client.listenerCount('message'),0)
console.log('Discord mock OK · 1 incoming, 1 outgoing, duplicates and unauthorized posts blocked')
