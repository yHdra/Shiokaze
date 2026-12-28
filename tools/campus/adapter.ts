import type {OpenClawPluginApi} from 'openclaw/plugin-sdk/core'
import type {Clock} from './clock/clock.ts'
import type {Stage} from './stage/stage.ts'
import type {TaskExtension,TaskStore} from './taskman/types.ts'
import type {Perception} from './perception/perception.ts'
import type {LocationService} from './location/register.ts'
import type {Messaging} from './messaging/messaging.ts'
import {inBackground} from './background.ts'
import {routeBetween} from './location/map.ts'
import {positionAt} from './location/location.ts'
import {existsSync} from 'node:fs'
import {mkdir,rename,writeFile} from 'node:fs/promises'
import path from 'node:path'
import {worldWikiDir} from './characters/card.ts'
import {pluginSkillText} from './skill-text.ts'
import {campus} from './shiokaze-runtime.mjs'

function enabled(api:OpenClawPluginApi):boolean{
  return existsSync(path.join(path.dirname(worldWikiDir(api)),'skills','shiokaze-life','SKILL.md'))
}
export function humanTrainer(id:string):boolean{
  return /^trainer_[a-z][a-z0-9_]{1,23}$/.test(id)
}
// Preserve actual player identity and location visibility, including when a
// guest disconnects. Only suppress model turns in a Shiokaze installation.
export function campusStage(api:OpenClawPluginApi,base:Stage):Stage{
  if(!enabled(api))return base
  return {...base,
    isSimulated:async id=>!humanTrainer(id)&&await base.isSimulated(id),
    simulated:ids=>base.simulated(ids.filter(id=>!humanTrainer(id)))
  }
}
export function campusExtensions(api:OpenClawPluginApi,clock:Clock,stage:Stage,location:LocationService,
    live:()=>{tasks:TaskStore;perception:Perception;messaging:Messaging},bindings:{attach?:(m:Messaging)=>void}):TaskExtension[]{
  const shared=path.dirname(worldWikiDir(api))
  if(!enabled(api))return []
  const store=api.runtime.state.openKeyedStore<unknown>({namespace:'shiokaze-life',retention:'retained'})
  const words=pluginSkillText(api)
  const life=campus({
    title:id=>location.world?.map.places.get(id)?.name,
    placeId:title=>{
      for(const [id,p] of location.world?.map.places??[])if(p.name.toLowerCase()===title)return id
      return undefined
    },
    minutes:(from,to)=>{
      const map=location.world?.map
      if(!map)return undefined
      try{return routeBetween(map,from,to).minutes}catch{return undefined}
    },
    present:async(id,where,at)=>{
      if(!await stage.presentAt(id,at))return false
      const record=await location.record(id)
      if(!record||record.since>at)return false
      const pos=positionAt(record,at)
      return pos.kind==='at'&&pos.placeId===where
    },
    now:()=>clock.now(),
    load:()=>store.lookup('campus'),
    save:async s=>{await store.register('campus',s)},
    simulated:id=>stage.isSimulated(id),
    place:async id=>(await location.placeOf(id))?.placeId,
    task:id=>live().tasks.lookup(id),
    company:(id,from,to)=>live().messaging.company(id,from,to),
    text:(k,args)=>words('shiokaze-life#'+k,args),
    deliver:async n=>live().perception.receive(n.id,{
      id:n.uid,sessionKey:'agent:'+n.id+':tasks',sender:'kazusa:shiokaze',
      timestamp:n.at,text:n.message.slice(0,600)
    }),
    publish:async board=>{
      const dir=path.resolve(shared,'../.state/shiokaze')
      await mkdir(dir,{recursive:true})
      const f=path.join(dir,'results.json')
      await writeFile(f+'.tmp',JSON.stringify(board,null,2))
      await rename(f+'.tmp',f)
    }
  })
  bindings.attach=life.attach
  let detach:(()=>void)|undefined
  const pending=new Set<Promise<void>>()
  api.registerService({
    apiVersion:2,id:'shiokaze-campus',
    stop:async()=>{detach?.();await Promise.allSettled([...pending])},
    start:({scheduler})=>{
      detach?.()
      detach=live().messaging.onAnyEvent(event=>{
        if(event.type!=='message'||scheduler.signal.aborted)return
        const d=event.delivery
        if(!d.chatId.startsWith('huddle:'))return
        inBackground(api,async()=>{
          const work=life.message(d)
          pending.add(work)
          try{await work}finally{pending.delete(work)}
        },()=>api.logger.warn('Shiokaze: could not process a meeting event'))
      })
      scheduler.signal.addEventListener('abort',detach,{once:true})
      scheduler.schedule({id:'campus',delayMs:1000,everyMs:3000,run:async()=>{
        if(scheduler.signal.aborted)return
        try{await clock.init();await life.tick()}
        catch(error){api.logger.warn('Shiokaze: '+String(error))}
      }})
    }
  })
  return [life.extension]
}
