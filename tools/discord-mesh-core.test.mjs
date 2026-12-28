// Интеграционный тест ядра: настоящий Messaging Kazusa, 26 героинь и один
// связанный тренер. Модели подменены счётчиками: история, Perception,
// decision-модель и исполнитель ответа считаются отдельно.
// Запуск: $env:SHIOKAZE_ENGINE='C:\Games\Kazusa-Shiokaze'; node --test tools/discord-mesh-core.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createRequire, registerHooks} from 'node:module'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {root} from './trainers.mjs'
import {generate} from './discord-mesh-install.mjs'
import {loadRoster} from './discord-mesh/roster.mjs'
import {DiscordMeshService} from './discord-mesh/service.mjs'
import {FakeKernel} from './discord-mesh/fake-kernel.mjs'
import {FakeDiscord} from './discord-mesh/fake-discord.mjs'
import {permissionBits, requiredPermissions} from './discord-mesh/policy.mjs'

const candidates = [
  process.env.SHIOKAZE_ENGINE,
  path.resolve(root, '..', '..', 'work', 'kazusa-full'),
].filter(Boolean)
const engine = candidates.find((dir) => fs.existsSync(path.join(dir, 'apps/kazusa/plugins/kazusa/src/messaging/messaging.ts')))
const skip = engine ? false : 'укажите SHIOKAZE_ENGINE на совместимую копию исходников Kazusa'

test('Ядро: 26 героинь + тренер — общая история всем, немедленная реакция 0..2, цепочка ботов и перезапуск', {skip}, async () => {
  const enginePath = path.resolve(engine)
  const patch = generate(enginePath)
  const plugin = path.join(enginePath, 'apps/kazusa/plugins/kazusa')
  const src = path.join(plugin, 'src')
  const local = pathToFileURL(src + path.sep).href
  const ts = createRequire(path.join(enginePath, 'package.json'))('typescript')
  const normalize = (file) => path.resolve(file).replaceAll('\\', '/').toLowerCase()
  const patchedMessaging = new Map([[normalize(patch.messagingPath), patch.files.get(patch.messagingPath)]])
  registerHooks({
    load(url, context, nextLoad) {
      if (!url.startsWith(local) || !url.endsWith('.ts')) return nextLoad(url, context)
      const file = fileURLToPath(url)
      const source = patchedMessaging.get(normalize(file)) ?? fs.readFileSync(file, 'utf8')
      const output = ts.transpileModule(source, {
        fileName: file,
        compilerOptions: {target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext},
      }).outputText
      return {format: 'module', source: output, shortCircuit: true}
    },
  })
  const load = (rel) => import(`${local}${rel}.ts`)
  const {Messaging} = await load('messaging/messaging')
  const {mirroredStore} = await load('messaging/message-store.fake')

  const roster = loadRoster(root)
  const ids = [...roster.ids]
  const trainer = 'trainer_aki'
  const rosterSet = new Set([...ids, trainer])
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shiokaze-mesh-core-'))
  const statePath = path.join(dir, 'state.json')
  const linkCodesPath = path.join(dir, 'links.json')
  let at = Date.parse('2026-04-06T07:00:00Z')

  const mapStore = () => {
    const map = new Map()
    return {
      lookup: async (key) => structuredClone(map.get(key)),
      register: async (key, value) => { map.set(key, structuredClone(value)) },
      entries: async () => [...map].map(([key, value]) => ({key, value: structuredClone(value), createdAt: at})),
      delete: async (key) => map.delete(key),
    }
  }
  const jobs = []
  const warnings = []
  const api = {
    rootDir: plugin,
    runtime: {state: {openKeyedStore: () => mapStore()}},
    lifecycle: {runInBackgroundContext: (fn) => { const job = fn(); jobs.push(job); return job }},
    logger: {warn: (message) => warnings.push(String(message))},
  }
  const clock = {init: async () => {}, time: () => at, now: () => ({simTime: at, speed: 1, formatted: new Date(at).toISOString()})}
  const release = new AbortController().signal

  let historyWrites = 0
  let decisionCalls = 0
  let replyCalls = 0
  let received = []
  const deliveries = []
  const messageStore = mirroredStore(new Map(), () => at)
  const conversationsStore = mapStore()
  const outboxStore = mapStore()
  const makeMessaging = () => {
    const instance = new Messaging({
      api,
      store: messageStore,
      conversations: conversationsStore,
      outbox: outboxStore,
      clock,
      release,
      ensureSession: async (copy) => `session:${copy.sessionKey}`,
      append: async (delivery, copy) => { historyWrites += 1; return `${delivery.id}:${copy.agentId}` },
      publish: async () => {},
      receive: async (agentId, stimulus) => { received.push({agentId, stimulus}) },
      nameOf: async (id) => roster.character(id)?.name ?? id,
      placeOf: async () => ({placeId: 'yard', title: 'Двор'}),
      warn: (message) => warnings.push(String(message)),
    })
    instance.onEvent((event) => { if (event.type === 'message') deliveries.push(event.delivery) })
    return instance
  }
  let messaging = makeMessaging()

  const flush = async () => {
    for (let i = 0; i < 400; i += 1) {
      if (jobs.length) await Promise.allSettled(jobs.splice(0))
      await new Promise((resolve) => setImmediate(resolve))
      let pending = false
      for (const delivery of messaging.deliveries.values()) {
        for (const copy of delivery.copies) {
          if (!copy.messageId || !copy.published) pending = true
          if (copy.role === 'user' && !copy.notified) pending = true
        }
      }
      if (!pending && !jobs.length) break
      await new Promise((resolve) => setTimeout(resolve, 2))
    }
    await new Promise((resolve) => setImmediate(resolve))
  }

  const seedService = async (name = 'core') => {
    const fakeKernel = new FakeKernel({now: () => at})
    const fakeDiscord = new FakeDiscord({permissions: permissionBits(requiredPermissions({forSetup: true})).toString()})
    let decisions = 0
    const decide = async (batch) => {
      decisions += 1
      decisionCalls += 1
      assert.ok(Object.keys(batch.questions).length <= 6, 'в решение уходит не больше 6 кандидатов')
      const answers = {}
      Object.keys(batch.questions).forEach((id, index) => {
        answers[id] = {type: 'boolean', probabilityTrue: index === 0 ? 0.92 : index === 1 ? 0.68 : 0.04}
      })
      return {status: 'ok', result: {answers}}
    }
    const service = new DiscordMeshService({
      config: {
        channelId: fakeDiscord.generalChannelId,
        guildId: fakeDiscord.guildId,
        decide,
        router: {maxResponders: 2, decisionCandidates: 6, threshold: 0.55},
        limits: {createPerHour: 50, createPerDay: 100, ownedActive: 50, invitesPerHour: 100, pendingPerInvitee: 50, maxGroupMembers: 40, maxActiveGroups: 100},
      },
      roster, kernel: fakeKernel, discord: fakeDiscord,
      statePath, linkCodesPath, now: () => at, logger: () => {},
    })
    await service.init()
    if (!service.state.conversations[chatId]) {
      service.state.conversations[chatId] = {
        chatId, kind: 'group', title: 'общий тест', ownerId: null, threadId: 'thread-core',
        status: 'open', access: 'open', createdAt: at, lastMessageAt: null, messageCount: 0,
      }
      await service.store.save()
    }
    return {service, get decisions() { return decisions }, resetDecisions() { decisions = 0 }}
  }

  // Общий канонический чат Mesh: 26 героинь + один связанный тренер.
  const chatId = await messaging.createOpenGroup('общий тест')
  const baseChat = messaging.chats.get(chatId)
  await messaging.saveChat({...baseChat, members: [...rosterSet].sort(), needsProjection: true}, () => {})
  await messaging.setJoinable(chatId, false)
  const sessionKey = `chat:group:${chatId.slice('group:'.length)}`
  const chat = messaging.chats.get(chatId)
  let seeded = await seedService()
  let service = seeded.service
  const state = () => service.state
  const sleeping = new Set()
  const tasks = new Map()
  const probes = {
    isSimulated: async (id) => roster.character(id) !== undefined && !sleeping.has(id),
    task: async (id) => tasks.get(id),
  }
  // helper for core test: byPlayer true and verified membership
  const setGate = (svc) => messaging.setNotifyGate((delivery, copy) => svc.shouldNotifyNow(delivery, copy.agentId, probes))
  setGate(service)

  let seq = 0
  const resetCounters = () => { historyWrites = 0; decisionCalls = 0; replyCalls = 0; received = []; seeded.resetDecisions() }
  const resetActivity = () => { state().activity = {}; state().activeChats = {} }
  const sendTrainer = async (text, requestId = `r${++seq}`) => {
    const result = await messaging.send(trainer, 'Аки', {sessionKey, text, requestId}, undefined, () => rosterSet, true)
    await flush()
    return result
  }
  const replyAs = async (agentId, text, requestId = `b${++seq}`) => {
    replyCalls += 1
    const result = await messaging.speak(agentId, roster.character(agentId).name, {sessionKey, messages: [text], requestId}, undefined, () => rosterSet, true)
    await flush()
    return result
  }
  const receivedIds = () => received.map((item) => item.agentId)
  const deliveryOf = (messageId) => deliveries.find((d) => d.id === messageId)

  try {
    // 1. Общее сообщение: история всем 27, Perception — максимум двоим, одно решение.
    resetCounters(); resetActivity()
    const greeting = await sendTrainer('Доброе утро, академия! Кто сегодня на треке?', 'greet')
    const greetDelivery = deliveryOf(greeting.messageId)
    assert.equal(greetDelivery.audience.length, 27, 'аудитория: 26 героинь + тренер')
    assert.equal(greetDelivery.copies.length, 27, 'копии истории записаны всем')
    assert.equal(historyWrites, 27, 'записей истории — по одной на участника')
    assert.equal(greetDelivery.copies.every((c) => Boolean(c.messageId)), true)
    assert.equal(greetDelivery.copies.filter((c) => c.role === 'user').every((c) => c.notified === true), true, 'невыбранные тоже помечены, без вечных повторов')
    assert.ok(received.length >= 1 && received.length <= 2, 'немедленных получателей Perception 1..2')
    assert.equal(new Set(receivedIds()).size, received.length, 'без дублей Perception')
    assert.equal(receivedIds().includes(trainer), false, 'сам тренер не получает модельный ход')
    assert.equal(received[0].stimulus.byPlayer, true)
    assert.equal(received[0].stimulus.oneToOne, false, 'группа из 27 — не личный чат')
    assert.equal(decisionCalls, 1, 'одно обращение к decision-модели на сообщение')
    const notChosen = ids.find((id) => !receivedIds().includes(id))
    assert.ok(notChosen)
    const opened = await messaging.readChat(notChosen, sessionKey)
    assert.ok(opened.lines.some((line) => line.text.includes('Доброе утро')), 'невыбранная героиня читает общую историю без принудительного хода')
    await flush()

    // 2. Обращение по имени: отвечает только адресат, без decision-модели.
    resetCounters(); resetActivity()
    await sendTrainer('Палмер, ты придёшь на трек?', 'mention')
    assert.deepEqual(receivedIds(), ['mejiro_palmer'])
    assert.equal(decisionCalls, 0, 'явное обращение не тратит decision-модель')
    assert.equal(historyWrites, 27, 'история по-прежнему у всех 27')

    // 3. Переход в другую ветку: activeChats влияет на выбор кандидатов.
    resetCounters(); resetActivity()
    state().activeChats.oguri_cap = chatId
    state().activeChats.special_week = 'group:other-branch'
    await sendTrainer('Доброе утро, академия! Кто сегодня на треке?', 'active-a')
    assert.ok(receivedIds().includes('oguri_cap'), 'героиня в этой ветке получает приоритет')
    assert.ok(!receivedIds().includes('special_week'), 'ушедшая в другую ветку не выбирается')
    assert.ok(received.length <= 2)
    resetCounters(); resetActivity()
    state().activeChats.special_week = chatId
    state().activeChats.oguri_cap = 'group:other-branch'
    await sendTrainer('Доброе утро, академия! Как настроение?', 'active-b')
    assert.ok(receivedIds().includes('special_week'), 'после перехода в эту ветку выбирается она')
    assert.ok(!receivedIds().includes('oguri_cap'))
    assert.ok(received.length <= 2)

    // 4. Спящая героиня: 0 немедленных получателей, но история всем.
    resetCounters(); resetActivity()
    for (const id of ids) tasks.set(id, {type: 'sleeping'})
    await sendTrainer('Доброе утро, академия! Все ещё спите?', 'sleep')
    assert.equal(historyWrites, 27, 'история записана и спящим')
    assert.equal(received.length, 0, 'спящих не будим: допустим ноль')
    assert.equal(decisionCalls, 0, 'без бодрствующих кандидатов решение не вызывается')
    const sleepingOpened = await messaging.readChat('special_week', sessionKey)
    assert.ok(sleepingOpened.lines.some((line) => line.text.includes('спите')), 'спящая сохраняет доступную ей историю')
    await flush()
    tasks.clear()

    // 5. Цепочка двух ботов: человек → бот1 → бот2, дальше без нового человека стоп.
    resetCounters(); resetActivity(); state().attention[chatId] = []
    await sendTrainer('Спешл Уик, расскажи про тренировку!', 'chain-human')
    assert.deepEqual(receivedIds(), ['special_week'])
    assert.equal(replyCalls, 0)
    resetCounters()
    const bot1 = await replyAs('special_week', 'Я приду на трек пораньше!', 'chain-bot-1')
    assert.equal(replyCalls, 1, 'исполнитель ответа вызван для первой героини')
    assert.equal(historyWrites, 27, 'реплика бота1 записана всем')
    assert.equal(received.length, 1, 'на реплику бота1 может ответить максимум один бот')
    const secondBot = receivedIds()[0]
    assert.ok(secondBot && secondBot !== 'special_week')
    assert.equal(decisionCalls, 1, 'выбор второго бота — одно решение')
    assert.ok(deliveryOf(bot1.messageIds[0]))
    resetCounters()
    const bot2 = await replyAs(secondBot, 'Тогда встретимся у скамейки!', 'chain-bot-2')
    assert.equal(replyCalls, 1, 'исполнитель ответа вызван для второй героини')
    assert.equal(historyWrites, 27, 'реплика бота2 записана всем')
    assert.equal(received.length, 0, 'после двух ботов подряд без человека цепочка остановлена')
    assert.equal(decisionCalls, 0)
    assert.ok(deliveryOf(bot2.messageIds[0]))
    resetCounters()
    await sendTrainer('Огури, а ты что думаешь?', 'chain-human-2')
    assert.deepEqual(receivedIds(), ['oguri_cap'], 'новое сообщение человека снова открывает цепочку')
    assert.equal(replyCalls, 0)

    // 6. Перезапуск и повторная доставка.
    const beforeRestart = await sendTrainer('Кто хочет добавить что-то перед перезапуском?', 'before-restart')
    const beforeDelivery = deliveryOf(beforeRestart.messageId)
    const allowedBefore = [...state().routing[beforeDelivery.id].allowed]
    assert.ok(allowedBefore.length <= 2)
    // Повтор того же requestId: Messaging возвращает ту же доставку, новых записей/уведомлений/решений нет.
    resetCounters()
    await sendTrainer('Кто хочет добавить что-то перед перезапуском?', 'before-restart')
    assert.equal(historyWrites, 0, 'повтор не пишет историю заново')
    assert.equal(received.length, 0, 'повтор не уведомляет Perception')
    assert.equal(decisionCalls, 0, 'повтор не вызывает decision-модель')
    assert.equal(seeded.decisions, 0)
    // Перезапуск: новый экземпляр Messaging + новый сервис из state.json;
    // старые решения берутся из сохранённого журнала, а не выбираются заново.
    messaging.setNotifyGate?.(undefined)
    messaging.dispose()
    messaging = makeMessaging()
    seeded = await seedService()
    service = seeded.service
    setGate(service)
    resetCounters()
    for (const id of ['special_week', 'oguri_cap', 'mejiro_palmer']) {
      await service.shouldNotifyNow(beforeDelivery, id, probes)
    }
    assert.equal(decisionCalls, 0, 'после перезапуска решение берётся из сохранённого состояния')
    assert.equal(seeded.decisions, 0)
    assert.equal(historyWrites, 0)
    assert.deepEqual([...state().routing[beforeDelivery.id].allowed], allowedBefore)
    // Новое сообщение после перезапуска снова проходит обычный путь.
    await sendTrainer('После перезапуска: кто на утреннюю пробежку?', 'after-restart')
    assert.ok(received.length >= 1 && received.length <= 2)
    assert.equal(decisionCalls, 1)
    assert.equal(historyWrites, 27)

    // 7. Штатные direct-чаты, стикеры и очный разговор не перехватываются Mesh-шлюзом.
    resetCounters(); resetActivity()
    await messaging.send('special_week', roster.character('special_week').name, {
      sessionKey: 'chat:direct:silence_suzuka', text: 'Привет, Сузука!', requestId: 'direct-text',
    }, undefined, () => rosterSet, false)
    await flush()
    assert.equal(historyWrites, 2, 'личный чат пишет историю обоим')
    assert.deepEqual(receivedIds(), ['silence_suzuka'], 'direct-чат доставляет Perception как раньше')
    assert.equal(decisionCalls, 0, 'Mesh не тратит decision-модель на direct-чат')
    assert.equal(received[0].stimulus.oneToOne, undefined)
    resetCounters()
    const stickerName = Object.keys(roster.character('special_week').stickers)[0]
    await messaging.speak('special_week', roster.character('special_week').name, {
      sessionKey: 'chat:direct:silence_suzuka',
      messages: [{text: `${roster.character('special_week').name}, стикер`, type: 'sticker', sticker: {name: stickerName, v: '1'}}],
      requestId: 'direct-sticker',
    }, undefined, () => rosterSet, true)
    await flush()
    assert.equal(historyWrites, 2)
    assert.deepEqual(receivedIds(), ['silence_suzuka'], 'стикер в личном чате работает штатно')
    assert.equal(decisionCalls, 0)
    resetCounters()
    const huddle = await messaging.speak('special_week', roster.character('special_week').name, {
      aloud: true, members: ['silence_suzuka'], messages: ['Привет на тренировке!'], requestId: 'huddle-1',
    }, undefined, () => rosterSet, true)
    await flush()
    assert.ok(huddle.messageIds.length >= 1, 'очный разговор создан')
    assert.equal(decisionCalls, 0, 'Mesh не вмешивается в huddle')
    assert.ok(receivedIds().includes('silence_suzuka'), 'очный разговор доставляет стимул собеседнице')

    assert.deepEqual(warnings, [], `предупреждений быть не должно: ${warnings.join(' | ')}`)
    assert.equal(chat.members.length, 27)

    // Auto seats use the same Messaging instance and the same human-only gate.
    resetCounters()
    state().general.chatId = chatId
    service.kernel.addMember = async (group, id) => {
      rosterSet.add(id)
      const current = messaging.chats.get(group)
      await messaging.saveChat({...current,members:[...current.members,id],needsProjection:true},()=>{})
      await messaging.projectChats()
    }
    service.kernel.onPlayerMessage = async ({trainerId,trainerName,text,discordMessageId}) => {
      await messaging.send(trainerId,trainerName,{sessionKey,text,requestId:'discord:'+discordMessageId},undefined,()=>rosterSet,true)
    }
    const joined = await service.simulateIncomingPlayer({discordUserId:'812345678901234567',username:'Нина',text:'Спешл Уик, как прошёл день?',messageId:'new-seat'})
    await flush()
    assert.equal(joined.ok,true)
    const actual = deliveries.find(d=>d.sender===joined.trainerId)
    assert.equal(actual.byPlayer,true)
    assert.equal(actual.senderName,'Нина · тренер')
    assert.equal(actual.audience.length,28)
    assert.ok(!receivedIds().includes(joined.trainerId)&&received.length<=2)
    assert.deepEqual(warnings,[])
  } finally {
    messaging.setNotifyGate?.(undefined)
    messaging.dispose()
    await service?.close?.()
    fs.rmSync(dir, {recursive: true, force: true})
  }
})
