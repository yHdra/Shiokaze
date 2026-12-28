import test from 'node:test'
import assert from 'node:assert/strict'
import {sceneHighlights} from './campus/scene-highlights.ts'

test('Главное · реальные реплики разных участников без лички, монологов и дублей',()=>{
  const send=(seq,chatId,senderId,time=seq)=>({kind:'message.sent',chatId,seq,simTime:time*60000,payload:{senderId,messageId:String(seq)}})
  const task={kind:'task.started',seq:7}
  const rows=[send(12,'direct:x','a'),send(11,'direct:x','b'),send(10,'group:x','a'),send(9,'group:x','b'),send(8,'huddle:c','a'),task,send(6,'huddle:c','a'),send(6,'huddle:c','b'),send(5,'huddle:c','b'),send(4,'huddle:c','c'),send(3,'huddle:d','a')]
  assert.deepEqual(sceneHighlights(rows),[rows[4],task,rows[8]])
  assert.deepEqual(sceneHighlights([send(3,'huddle:a','a',44),send(2,'huddle:a','b',2)]),[])
  assert.deepEqual(sceneHighlights([send(2,'huddle:a','a',1440),send(1,'huddle:a','b',1439)]),[])
})
