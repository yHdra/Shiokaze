// Called from plans-playtest --ui. Render the installed component, using the
// native web sendMessage client. Replace only HTTP transport and actor lookup.
import {createRequire,registerHooks} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'

export async function playPanel({engine,messaging,trainer,peer,now,settle,plan,load,boot}){
 const web=pathToFileURL(path.resolve(engine,'apps/web')+path.sep).href
 const require=createRequire(path.join(engine,'apps/web/package.json'))
 const ts=require('typescript')
 const {JSDOM}=require('jsdom')
 const dom=new JSDOM('<!doctype html><body></body>',{url:'https://test.invalid'})
 const hook=registerHooks({
  resolve(s,ctx,next){
   if(ctx.parentURL?.startsWith(web)&&s==='../http')return next(s+'.ts',ctx)
   return next(s,ctx)
  },
  load(url,ctx,next){
   if(!url.startsWith(web)||!url.match(/\.tsx?$/))return next(url,ctx)
   const source=ts.transpileModule(fs.readFileSync(fileURLToPath(url),'utf8'),{
    fileName:fileURLToPath(url),compilerOptions:{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}
   }).outputText
   return {format:'module',source,shortCircuit:true}
  }
 })
 const previous=globalThis.fetch
 let cleanup
 try{
  globalThis.window=dom.window
  globalThis.document=window.document
  const {createElement}=require('react')
  const rtl=require('@testing-library/react')
  cleanup=rtl.cleanup
  const {fireEvent,render,screen,waitFor}=rtl
  const {MeetingPanel}=await import(web+'features/chats/shiokaze-meeting.tsx')
  const {sendMessage}=await import(web+'lib/source/chats/http.ts')
  const {DELIVERY_REQUEST}=await load('messaging/conversations')
  const sessionKey='agent:'+trainer+':chat:direct:'+peer
  const lines=[]
  let lastRequest,actual=trainer
  const post=async input=>{
   const params=DELIVERY_REQUEST.parse(input)
   return messaging.send(actual,'Аки',params,undefined,undefined,true)
  }
  globalThis.fetch=async(url,init)=>{
   assert.equal(new URL(url).pathname,'/kazusa/send')
   assert.equal(init.method,'POST')
   try{
    lastRequest=JSON.parse(init.body)
    const result=await post(lastRequest)
    return Response.json(result)
   }catch(e){return Response.json({error:e.message},{status:400})}
  }
  const props={self:trainer,peer,now,send:async(text,requestId)=>{
   const {message}=await sendMessage({sessionKey,requestId,text})
   lines.push(message)
   return message
  }}
  const element=()=>createElement(MeetingPanel,{...props,messages:[...lines]})
  const view=render(element())
  const refresh=()=>view.rerender(element())
  const click=name=>fireEvent.click(screen.getByRole('button',{name}))
  const change=(name,value)=>fireEvent.change(screen.getByLabelText(name),{target:{value}})
  const status=async re=>{
   await waitFor(()=>assert.match(screen.getByRole('status').textContent,re))
   await settle()
   refresh()
  }
  async function incoming(text){
   const result=await messaging.send(peer,peer,{members:[trainer],text,requestId:crypto.randomUUID()})
   await settle()
   lines.push(result.message)
   refresh()
  }
  click('Встреча')
  assert.equal(screen.getByLabelText('Игровое время').value,'2026-04-09T09:30')
  assert.equal(screen.getByLabelText('Место').options.length,28)
  change('Игровое время','2026-04-09T08:30')
  assert.ok(screen.getByRole('button',{name:'Пригласить'}).disabled)
  change('Игровое время','2026-04-09T12:15')
  change('Место','cafeteria')
  change('Окно','45')
  click('Пригласить')
  await status(/Отправлено.*Столовая · 45 мин/)
  assert.equal((await plan(peer,trainer)).where,'cafeteria')
  assert.equal((await post(lastRequest)).message.sequence,lines[0].sequence)
  assert.equal(screen.queryByRole('button',{name:'Принять'}),null)
  const sticker=await messaging.send(peer,peer,{members:[trainer],requestId:crypto.randomUUID(),type:'sticker',sticker:{name:'gif-wave',v:'a'},text:'Машет рукой'})
  assert.equal(sticker.message.type,'sticker')
  await incoming('Пример `#нет 09.04 12:15 cafeteria`')
  assert.equal(lines.at(-1).text,'Пример `#нет 09.04 12:15 cafeteria`')
  await incoming('**Давай!** #друзья')
  assert.equal(lines.at(-1).text,'**Давай!** #друзья')
  assert.ok(!(await plan(peer,trainer)).accepted)
  await incoming('Хорошо! #иду 09.04 12:15 Столовая')
  assert.ok((await plan(peer,trainer)).accepted)
  change('Игровое время','2026-04-09T14:00')
  change('Место','shop')
  click('Предложить перенос')
  await status(/Отправлено.*Новое время.*Школьный магазин/)
  assert.ok(!(await plan(peer,trainer)).accepted)
  click('Отменить встречу')
  await status(/Отправлено.*Отмена/)
  assert.equal(await plan(peer,trainer),undefined)
  await incoming('Прогуляемся? #встреча 09.04 17:00 yard 30')
  await boot()
  actual='trainer_other'
  click('Принять')
  await status(/Не подтверждено.*Роль/)
  assert.ok(!(await plan(peer,trainer)).accepted)
  actual=trainer
  click('Принять')
  await status(/Отправлено.*Согласие/)
  assert.ok((await plan(peer,trainer)).accepted)
  click('Отменить встречу')
  await status(/Отправлено.*Отмена/)
  await incoming('#встреча 09.04 17:00 yard 30')
  const stale=lines.at(-1).sequence
  click('Отказаться')
  await status(/Отправлено.*Отказ/)
  assert.equal(await plan(peer,trainer),undefined)
  await incoming('#встреча 09.04 17:00 yard 30')
  await assert.rejects(post({sessionKey,requestId:['meeting',trainer,peer,stale,crypto.randomUUID()].join(':'),text:'#иду 09.04 17:00 yard'}),/План изменился/)
  assert.ok(!(await plan(peer,trainer)).accepted)
  assert.ok(lines.filter(line=>!line.text.startsWith('Пример')).every(line=>!/#(иду|перенос|встреча|отмена|нет) /.test(line.text)))
  console.log('UI OK · React/JSDOM, 28 places, web sendMessage, native schemas, role & stale guards, acceptance, decline, change, cancellation, retry, Markdown')
 }finally{
  globalThis.fetch=previous
  cleanup?.()
  hook.deregister()
  dom.window.close()
  delete globalThis.window
  delete globalThis.document
 }
}
