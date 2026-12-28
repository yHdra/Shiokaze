import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  loadRoster, rosterSummary,
} from './discord-mesh/roster.mjs'
import {
  TOOL_NAMES, requiredPermissions, permissionBits, Permissions, missingPermissions, containsSecretLike,
  validateTitle, validateMessage, assertNoSecret, safeWebhookName, readableDiscordMessage, isSnowflake,
} from './discord-mesh/policy.mjs'
import {DiscordRest, checkChannelPermissions, computeChannelPermissions, DiscordApiError} from './discord-mesh/client.mjs'
import {DiscordGateway, DEFAULT_INTENTS} from './discord-mesh/gateway.mjs'
import {MessageRouter, LoopGuard, naturalDelayMs, stableJitter} from './discord-mesh/router.mjs'
import {JsonStateStore, LinkCodeStore, emptyState} from './discord-mesh/state.mjs'
import {DiscordMeshService, startAssetServer} from './discord-mesh/service.mjs'
import {FakeKernel} from './discord-mesh/fake-kernel.mjs'
import {FakeDiscord} from './discord-mesh/fake-discord.mjs'
import {sharedPlans} from './campus/plans.mjs'

const ROOT = process.cwd()
const roster = loadRoster(ROOT)
const ALL_PERMS = permissionBits(requiredPermissions({forSetup: true}))

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'shiokaze-mesh-test-'))
}

async function makeService(options = {}) {
  const dir = options.dir ?? tempDir()
  const clock = {t: options.start ?? 1_800_000_000_000}
  const now = () => clock.t
  const kernel = options.kernel ?? new FakeKernel({now})
  const discord = options.discord ?? new FakeDiscord({
    permissions: options.permissions ?? ALL_PERMS.toString(),
    guildId: options.guildId,
    botId: options.botId,
    appId: options.appId,
  })
  const service = new DiscordMeshService({
    config: {
      channelId: discord.generalChannelId,
      guildId: discord.guildId,
      publicBaseUrl: 'https://cdn.shiokaze.example',
      allowedTrainerIds: ['trainer_aki', 'trainer_mika', 'trainer_bob'],
      ...(options.config ?? {}),
    },
    roster, kernel, discord,
    statePath: path.join(dir, 'state.json'),
    linkCodesPath: path.join(dir, 'link-codes.json'),
    now,
    logger: options.logger ?? (() => {}),
  })
  await service.init()
  kernel.setSink((delivery) => service.onKernelMessage(delivery))
  return {service, kernel, discord, clock, dir, now}
}

let interactionSeq = 0
function command(service, user, name, options = []) {
  interactionSeq += 1
  return service.handleInteraction({id: `cmd-${interactionSeq}`, token: `tok-${interactionSeq}`, type: 2, data: {name, options}, member: {user}})
}
function component(service, user, customId) {
  interactionSeq += 1
  return service.handleInteraction({id: `cmp-${interactionSeq}`, token: `tok-${interactionSeq}`, type: 3, data: {custom_id: customId, component_type: 2}, member: {user}})
}
function lastReply(discord) {
  return [...discord.interactions].reverse().find((item) => item.edited)?.payload
}
function buttonsOf(payload) {
  return (payload?.components ?? []).flatMap((row) => row.components ?? [])
}
function dmForInvite(discord, inviteId) {
  return discord.channelMessages.find((m) => (m.components ?? []).some((row) => row.components.some((b) => b.custom_id.includes(inviteId))))
}
function buttonIdFor(payload, inviteId, label) {
  const button = buttonsOf(payload).find((b) => b.custom_id.includes(inviteId) && (!label || b.label === label))
  return button?.custom_id
}
async function issueAndLink(service, user, trainerId, clock) {
  const issued = await service.linkCodes.issue(trainerId, {now: clock.t})
  const result = await command(service, user, 'link', [{name: 'code', value: issued.code}])
  return result
}

test('Реестр: 26 героинь, только свои аватарки, стикеры и реакции', () => {
  const summary = rosterSummary(roster)
  assert.equal(summary.count, 26)
  assert.equal(new Set(roster.ids).size, 26)
  assert.equal(new Set(roster.ids.map((id) => roster.character(id).name)).size, 26)
  for (const id of roster.ids) {
    const c = roster.character(id)
    assert.ok(fs.existsSync(c.avatarFile), `аватар ${id}`)
    assert.ok(c.avatarFile.startsWith(path.join(ROOT, 'world', 'shiokaze', 'workspaces', id)), `аватар только из workspace ${id}`)
    assert.ok(Object.keys(c.stickers).length > 0, `стикеры ${id}`)
    for (const [name, sticker] of Object.entries(c.stickers)) {
      assert.ok(sticker.file.startsWith(`world/shiokaze/workspaces/${id}/stickers/`), `стикер ${id}/${name} только из личной папки`)
      assert.ok(fs.existsSync(roster.stickerFile(id, name)))
    }
    assert.ok(c.summary.length > 0 && c.styleSource.endsWith(`${id}.md`))
    assert.ok(c.reaction)
  }
  const foreign = Object.keys(roster.character('special_week').stickers).find((n) => !roster.sticker('oguri_cap', n))
  assert.ok(foreign, 'нужен стикер, которого нет у Огури')
  assert.equal(roster.sticker('oguri_cap', foreign), undefined)
  assert.equal(roster.stickerFile('oguri_cap', foreign), undefined)
  assert.equal(roster.stickerFile('special_week', '../avatar'), undefined)
  assert.equal(roster.stickerFile('special_week', '..\\avatar'), undefined)
  const url = roster.avatarUrl('special_week', 'https://cdn.example/')
  assert.match(url, /^https:\/\/cdn\.example\/avatars\/special_week\.png\?v=[a-f0-9]{10}$/)
  assert.equal(roster.avatarUrl('special_week', ''), undefined)
  assert.throws(() => roster.avatarUrl('special_week', 'ftp://bad'))
  // Резолв по имени, короткому имени и id.
  assert.equal(roster.resolve('Палмер').id, 'mejiro_palmer')
  assert.equal(roster.resolve('Дайтаку Гелиос').id, 'daitaku_helios')
  assert.equal(roster.resolve('daiichi_ruby').id, 'daiichi_ruby')
  assert.equal(roster.resolve('нет такой'), undefined)
})

test('Политика: секреты, лимиты, права без Administrator, безопасные имена', () => {
  const required = requiredPermissions({forSetup: true})
  assert.ok(!required.includes('Administrator'))
  assert.ok(!required.includes('ManageMessages'))
  assert.ok(required.includes('CreatePrivateThreads') && required.includes('ManageThreads') && required.includes('ManageWebhooks'))
  assert.equal(missingPermissions(0n, required).length, required.length)
  assert.deepEqual(missingPermissions(ALL_PERMS, required), [])
  assert.equal(validateTitle('  ТУСА   В СУББОТУ 🔥  '), 'ТУСА В СУББОТУ 🔥')
  assert.throws(() => validateTitle(''), /пустым/)
  assert.throws(() => validateTitle('x'.repeat(81)), /длиннее/)
  assert.throws(() => validateTitle(`ТУСА ${'sk-' + 'a'.repeat(24)}`), /секрет|токен/)
  assert.throws(() => validateMessage('   '), /пустое/)
  assert.throws(() => validateMessage('я'.repeat(1001)), /длиннее/)
  for (const secret of [
    `sk-${'a'.repeat(24)}`,
    `MTA${'x'.repeat(22)}.${'abcdef'}.${'y'.repeat(27)}`,
    '-----BEGIN PRIVATE KEY-----',
    `Bearer ${'a'.repeat(20)}`,
    'token = "abcdefghijklmnop"',
    'x'.repeat(90),
  ]) {
    assert.ok(containsSecretLike(secret), `секрет должен определяться: ${secret.slice(0, 20)}`)
    assert.throws(() => assertNoSecret(secret), /секрет|токен/)
  }
  assert.equal(containsSecretLike('Обычное сообщение про тренировку и стикер 🍙'), false)
  assert.ok(safeWebhookName('discord clyde').includes('\u200d'))
  assert.ok(Array.from(safeWebhookName('я'.repeat(100))).length <= 80)
  assert.equal(isSnowflake('123456789012345678'), true)
  assert.equal(isSnowflake('123'), false)
  assert.equal(readableDiscordMessage({content: 'Привет <@123456789012345678>!', mentions: [{id: '123456789012345678', username: 'aki', global_name: 'Аки'}]}), 'Привет @Аки!')
  assert.ok(!readableDiscordMessage({content: '<@123456789012345678>', mentions: [{id: '123456789012345678', username: 'aki'}]}).includes('123456789012345678'))
})

test('Инструменты Mesh: discord_send_message не конфликтует со штатным send_message Kazusa', () => {
  assert.ok(TOOL_NAMES.includes('discord_send_message'))
  assert.equal(TOOL_NAMES.includes('send_message'), false, 'имя send_message остаётся только у штатного Messaging Kazusa')
  const source = fs.readFileSync(path.join(ROOT, 'tools', 'discord-mesh-engine-plugin.ts'), 'utf8')
  const names = [...source.matchAll(/^ {4}name: "([^"]+)",$/gm)].map((m) => m[1])
  assert.deepEqual([...names].sort(), [...TOOL_NAMES].sort())
  assert.ok(!names.includes('send_message'))
})

test('Права канала: overwrite роли и участника, обычный участник без Administrator', () => {
  const guild = {id: '100000000000000001', owner_id: '999', roles: [
    {id: '100000000000000001', permissions: '0'},
    {id: '200', permissions: permissionBits(requiredPermissions({forSetup: true})).toString()},
  ]}
  const member = {user: {id: '300'}, roles: ['200']}
  const channel = {id: '400', permission_overwrites: [
    {type: 0, id: '200', allow: '0', deny: String(Permissions.SendMessages)},
    {type: 1, id: '300', allow: String(Permissions.SendMessages), deny: '0'},
  ]}
  const report = checkChannelPermissions({guild, member, channel, roles: guild.roles, names: requiredPermissions({forSetup: true})})
  assert.equal(report.ok, true)
  assert.equal(report.isAdmin, false)
  // Для другого участника без личного overwrite отправка запрещена.
  const other = {user: {id: '301'}, roles: ['200']}
  const checkOther = checkChannelPermissions({guild, member: other, channel, roles: guild.roles, names: requiredPermissions({forSetup: true})})
  assert.equal(checkOther.ok, false)
  assert.ok(checkOther.missing.includes('SendMessages'))
  // Administrator обходит overwrite.
  const admin = {user: {id: '302'}, roles: ['201']}
  guild.roles.push({id: '201', permissions: String(Permissions.Administrator)})
  assert.ok((computeChannelPermissions(guild, admin, channel, guild.roles) & Permissions.Administrator) === Permissions.Administrator)
})

test('DiscordRest: приватная ветка, вебхук с thread_id и файлом, 429, команды', async () => {
  const calls = []
  let respond429 = false
  const fetchImpl = async (url, init) => {
    calls.push({url, init})
    if (respond429) {
      respond429 = false
      return new Response(JSON.stringify({retry_after: 0.001}), {status: 429, headers: {'content-type': 'application/json'}})
    }
    if (url.endsWith('/threads')) return new Response(JSON.stringify({id: '555', type: 12, name: 'ТУСА', thread_metadata: {archived: false}}), {status: 201, headers: {'content-type': 'application/json'}})
    if (url.includes('/webhooks/') && init.method === 'POST') return new Response(JSON.stringify({id: '777', channel_id: '555'}), {status: 200, headers: {'content-type': 'application/json'}})
    if (url.endsWith('/commands')) return new Response(JSON.stringify([{name: 'link'}, {name: 'chat'}]), {status: 200, headers: {'content-type': 'application/json'}})
    if (url.endsWith('/users/@me')) return new Response(JSON.stringify({id: '200', username: 'Bot'}), {status: 200, headers: {'content-type': 'application/json'}})
    return new Response(JSON.stringify({ok: true}), {status: 200, headers: {'content-type': 'application/json'}})
  }
  const rest = new DiscordRest({token: 'test-token-not-real', fetchImpl, sleep: async () => {}})
  const thread = await rest.startPrivateThread('400', {name: 'ТУСА В СУББОТУ 🔥', autoArchiveDuration: 1440, invitable: false})
  assert.equal(thread.type, 12)
  const threadCall = calls.find((c) => c.url.endsWith('/channels/400/threads'))
  assert.deepEqual(JSON.parse(threadCall.init.body), {name: 'ТУСА В СУББОТУ 🔥', type: 12, invitable: false, auto_archive_duration: 1440, rate_limit_per_user: 0})
  const posted = await rest.executeWebhook('900', 'hook-token', {
    threadId: '555', username: 'Меджиро Палмер', avatarUrl: 'https://cdn.example/avatars/mejiro_palmer.png',
    content: 'Приду!', file: {name: 'happy.png', data: Buffer.from('PNG'), contentType: 'image/png'},
  })
  assert.equal(posted.id, '777')
  const webhookCall = calls.find((c) => c.url.includes('/webhooks/900/hook-token'))
  assert.ok(webhookCall.url.includes('thread_id=555'))
  assert.ok(webhookCall.url.includes('wait=true'))
  assert.ok(!webhookCall.init.headers.Authorization, 'вебхук выполняется по токену вебхука, без Bot-заголовка')
  assert.ok(webhookCall.init.body instanceof FormData)
  const payload = JSON.parse(webhookCall.init.body.get('payload_json'))
  assert.equal(payload.username, 'Меджиро Палмер')
  assert.equal(payload.avatar_url, 'https://cdn.example/avatars/mejiro_palmer.png')
  assert.equal(payload.content, 'Приду!')
  assert.deepEqual(payload.allowed_mentions, {parse: []})
  assert.ok(webhookCall.init.body.get('files[0]'))
  // Без файла — обычный JSON.
  calls.length = 0
  await rest.executeWebhook('900', 'hook-token', {threadId: '555', content: 'Текст', username: 'Дайтаку Гелиос'})
  const jsonCall = calls.at(-1)
  assert.match(jsonCall.init.headers['Content-Type'], /application\/json/)
  assert.equal(JSON.parse(jsonCall.init.body).content, 'Текст')
  // 429 повторяется один раз.
  calls.length = 0
  respond429 = true
  const current = await rest.getCurrentUser()
  assert.equal(current.id, '200')
  assert.equal(calls.filter((c) => c.url.endsWith('/users/@me')).length, 2)
  // Ошибка 403 содержит статус.
  const bad = new DiscordRest({token: 't', fetchImpl: async () => new Response(JSON.stringify({message: 'Missing Permissions', code: 50013}), {status: 403})})
  await assert.rejects(() => bad.getCurrentUser(), (error) => error instanceof DiscordApiError && error.status === 403 && error.code === 50013)
})

test('Gateway: Identify с минимальными intents, READY и dispatch', async () => {
  const sockets = []
  class FakeWS {
    constructor(url) {
      this.url = url; this.readyState = 0; this.sent = []; this.listeners = new Map(); sockets.push(this)
    }
    addEventListener(type, fn) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]) }
    emit(type, event) { for (const fn of this.listeners.get(type) ?? []) fn(event) }
    send(data) { this.readyState = 1; this.sent.push(JSON.parse(data)) }
    close(code = 1000) { this.readyState = 3; this.emit('close', {code}) }
  }
  const gateway = new DiscordGateway({token: 'tok', WebSocketImpl: FakeWS, reconnect: false, logger: () => {}})
  const events = []
  gateway.on('dispatch', (name, data) => events.push([name, data]))
  const ready = gateway.connect()
  const ws = sockets[0]
  ws.readyState = 1
  ws.emit('message', {data: JSON.stringify({op: 10, d: {heartbeat_interval: 60_000}})})
  const identify = ws.sent.find((p) => p.op === 2)
  assert.ok(identify, 'Identify отправлен')
  assert.equal(identify.d.token, 'tok')
  assert.equal(identify.d.intents, DEFAULT_INTENTS)
  assert.equal(identify.d.intents, (1 << 0) | (1 << 9) | (1 << 15))
  ws.emit('message', {data: JSON.stringify({op: 0, s: 1, t: 'READY', d: {session_id: 'sess', user: {id: '200', username: 'Bot'}, application: {id: '300'}}})})
  await ready
  assert.equal(gateway.sessionId, 'sess')
  assert.equal(gateway.applicationId, '300')
  ws.emit('message', {data: JSON.stringify({op: 0, s: 2, t: 'MESSAGE_CREATE', d: {id: 'm1', content: 'Привет'}})})
  assert.equal(events.at(-1)[0], 'MESSAGE_CREATE')
  await gateway.close()
  assert.equal(ws.sent.length >= 1, true)

  // Фатальный отказ (неверный токен) обязан отклонить connect(), а не притвориться готовым.
  const sockets2 = []
  class FatalWS extends FakeWS {
    constructor(url) { super(url); sockets2.push(this) }
  }
  const broken = new DiscordGateway({token: 'bad', WebSocketImpl: FatalWS, reconnect: false, logger: () => {}})
  const fatal = broken.connect()
  sockets2[0].emit('close', {code: 4004})
  await assert.rejects(fatal, /токен/i)
  assert.equal(broken.ready, false)
})

test('Маршрутизация: не более двух отвечающих, кэш, decision-модель и антиспам ботов', async () => {
  let clock = 1_000_000
  let decisionCalls = 0
  const decide = async (batch) => {
    decisionCalls += 1
    assert.ok(Object.keys(batch.questions).length <= 6, 'в дешёвую модель уходит максимум 6 кандидатов')
    const answers = {}
    const ids = Object.keys(batch.questions)
    ids.forEach((id, index) => {
      answers[id] = {type: 'boolean', probabilityTrue: index === 0 ? 0.92 : index === 1 ? 0.7 : 0.08}
    })
    return {status: 'ok', result: {answers}}
  }
  const router = new MessageRouter({
    roster, decide, now: () => clock, maxResponders: 2, decisionCandidates: 6,
    logger: () => {},
  })
  const activity = Object.fromEntries(roster.ids.map((id) => [id, {status: 'online'}]))
  activity.mejiro_palmer = {status: 'online', activeChatId: 'group:track'}
  activity.daiichi_ruby = {status: 'busy'}
  const routed = await router.route({chatId: 'group:track', messageId: 'm1', text: 'Привет всем! Кто на трек?', senderId: 'trainer_aki', members: ['trainer_aki', ...roster.ids], activity, recent: []})
  assert.equal(routed.source, 'decision')
  assert.equal(routed.responders.length, 2)
  assert.ok(routed.responders.length < 26)
  assert.equal(decisionCalls, 1)
  const cached = await router.route({chatId: 'group:track', messageId: 'm1', text: 'Привет всем! Кто на трек?', senderId: 'trainer_aki', members: ['trainer_aki', ...roster.ids], activity, recent: []})
  assert.equal(cached.source, 'cache')
  assert.equal(decisionCalls, 1)
  // Явное упоминание — без вызова модели, только упомянутая.
  const mention = await router.route({chatId: 'group:track', messageId: 'm2', text: 'Палмер, ты придёшь на тренировку?', senderId: 'trainer_aki', members: [...roster.ids], activity, recent: []})
  assert.equal(mention.source, 'mention')
  assert.deepEqual(mention.responders, ['mejiro_palmer'])
  assert.equal(decisionCalls, 1)
  // Спящую не будим, даже если упомянули.
  const sleepy = {...activity, mejiro_palmer: {status: 'sleeping'}}
  const asleep = await router.route({chatId: 'group:track', messageId: 'm3', text: 'Палмер, ты спишь?', senderId: 'trainer_aki', members: [...roster.ids], activity: sleepy, recent: []})
  assert.ok(!asleep.responders.includes('mejiro_palmer'))
  // Смена активности сбрасывает ключ кэша.
  clock += 10_000
  const changedActivity = {...activity, mejiro_palmer: {status: 'online', activeChatId: 'group:track'}}
  await router.route({chatId: 'group:track', messageId: 'm1', text: 'Привет всем! Кто на трек?', senderId: 'trainer_aki', members: [...roster.ids], activity: changedActivity, recent: []})
  assert.equal(decisionCalls, 2, 'кэш учитывает активность')
  // Недоступная модель — детерминированный fallback.
  const fallback = new MessageRouter({roster, decide: async () => ({status: 'unavailable', reason: 'circuit-open'}), now: () => clock})
  const f = await fallback.route({chatId: 'group:track', messageId: 'm4', text: 'Доброе утро, академия!', senderId: 'trainer_aki', members: [...roster.ids], activity, recent: []})
  assert.equal(f.source, 'heuristic')
  assert.ok(f.responders.length <= 2)
  assert.equal(fallback.stats.fallbacks, 1)

  // Антиспам: 4 реплики ботов подряд, пятая блокируется; человек сбрасывает серию.
  let t = 10_000_000
  const guard = new LoopGuard({now: () => t, maxConsecutiveBots: 4, maxInWindow: 6, perCharacterCooldownMs: 1000})
  for (let i = 0; i < 4; i += 1) {
    t += 2000
    assert.equal(guard.allow('chat', {senderId: `char_${i}`, isBot: true, at: t}).ok, true)
  }
  t += 2000
  assert.equal(guard.check('chat', {senderId: 'char_x', isBot: true, at: t}).ok, false)
  assert.equal(guard.allow('chat', {senderId: 'trainer_aki', isBot: false, at: t}).ok, true)
  t += 2000
  assert.equal(guard.allow('chat', {senderId: 'char_x', isBot: true, at: t}).ok, true)
  t += 100
  assert.equal(guard.check('chat', {senderId: 'char_x', isBot: true, at: t}).reason, 'cooldown')
  const delay = naturalDelayMs('Привет! Как дела на тренировке?', 'm1')
  assert.ok(delay >= 900 && delay <= 7000)
  assert.equal(stableJitter('same'), stableJitter('same'))
})

test('Сервис: беседа Гелиоса, приглашения, приватность, стикеры, архив и лимиты', async () => {
  const {service, kernel, discord, clock, dir} = await makeService()
  try {
    // Чужая глобальная команда того же приложения не должна удаляться setup'ом.
    discord.commands = [{id: '999', name: 'other-feature', description: 'чужая команда'}]
    const setup = await service.setupServer({guildId: discord.guildId})
    assert.equal(setup.category.name, 'Академия Трэйсен')
    assert.equal(setup.channel.name, 'общий')
    assert.equal(setup.permissions.ok, true)
    assert.equal(setup.permissions.administrator, false)
    assert.equal(setup.webhook.name, 'Shiokaze')
    assert.ok(setup.commands.includes('link') && setup.commands.includes('chat') && setup.commands.includes('newchat'))
    assert.ok(discord.commands.some((c) => c.name === 'other-feature'), 'чужая команда сохранена')
    assert.ok(discord.commands.some((c) => c.name === 'join') && discord.commands.some((c) => c.name === 'unlink'))
    assert.ok(discord.channelMessages.length === 0)
    assert.equal(service.state.webhookToken.startsWith('wh-token-'), true)

    const created = await service.tool('daitaku_helios', 'create_group_chat', {title: 'ТУСА В СУББОТУ 🔥', members: ['Палмер', 'Руби']})
    assert.equal(created.title, 'ТУСА В СУББОТУ 🔥')
    assert.equal(service.state.conversations[created.chat_id].status, 'open')
    assert.equal(service.state.conversations[created.chat_id].threadId, created.thread_id)
    assert.equal(discord.threads.get(created.thread_id).type, 12)
    assert.equal(discord.threads.get(created.thread_id).thread_metadata.invitable, false)
    assert.equal(created.invited.length, 2)
    assert.deepEqual(created.invited.map((i) => i.id), ['mejiro_palmer', 'daiichi_ruby'])
    assert.equal(kernel.notifications.length, 2)
    assert.equal(service.state.activeChats.daitaku_helios, created.chat_id)

    // Руби отклоняет, Палмер принимает.
    const declined = await service.tool('daiichi_ruby', 'decline_invitation', {})
    assert.equal(declined.declined, true)
    const accepted = await service.tool('mejiro_palmer', 'accept_invitation', {})
    assert.equal(accepted.accepted, true)
    assert.deepEqual((await kernel.members(created.chat_id)).sort(), ['daitaku_helios', 'mejiro_palmer'])
    assert.equal(service.state.activeChats.mejiro_palmer, created.chat_id)

    // Приватность: Руби не в беседе.
    for (const call of [
      () => service.tool('daiichi_ruby', 'get_unread_messages', {chat_id: created.chat_id}),
      () => service.tool('daiichi_ruby', 'discord_send_message', {chat_id: created.chat_id, text: 'Подслушаю'}),
      () => service.tool('daiichi_ruby', 'get_chat_members', {chat_id: created.chat_id}),
      () => service.tool('daiichi_ruby', 'invite_character', {chat_id: created.chat_id, character: 'daiichi_ruby'}),
      () => service.tool('daiichi_ruby', 'switch_chat', {chat_id: 'ТУСА В СУББОТУ 🔥'}),
    ]) {
      await assert.rejects(call, (error) => {
        assert.match(error.message, /Беседа не найдена или недоступна/)
        assert.ok(!error.message.includes('ТУСА'), 'название закрытой беседы не утекает')
        return true
      })
    }
    // Даже если ядро по ошибке пришлёт событие от не-участницы, сервис не опубликует.
    const before = discord.webhookCalls.length
    await service.onKernelMessage({chatId: created.chat_id, sender: 'daiichi_ruby', senderName: 'Дайичи Руби', text: 'утечка', type: 'speech'})
    assert.equal(discord.webhookCalls.length, before)

    // Сообщения и вебхуки в приватной ветке.
    await service.tool('daitaku_helios', 'discord_send_message', {text: 'Кто на трек в субботу? 🏇'})
    let call = discord.webhookCalls.at(-1)
    assert.equal(call.thread_id, created.thread_id)
    assert.equal(call.username, 'Дайтаку Гелиос')
    assert.equal(call.avatar_url, roster.avatarUrl('daitaku_helios', 'https://cdn.shiokaze.example'))
    assert.equal(call.content, 'Кто на трек в субботу? 🏇')
    assert.deepEqual(call.allowed_mentions, {parse: []})
    // Палмер пишет и отправляет только свой стикер.
    const palmerSticker = Object.keys(roster.character('mejiro_palmer').stickers)[0]
    assert.ok(palmerSticker)
    clock.t += 5000
    await service.tool('mejiro_palmer', 'switch_chat', {chat_id: created.chat_id})
    await service.tool('mejiro_palmer', 'discord_send_message', {text: 'Я приду!'})
    assert.equal(discord.webhookCalls.at(-1).username, 'Меджиро Палмер')
    clock.t += 5000
    await service.tool('mejiro_palmer', 'send_sticker', {sticker: palmerSticker})
    const stickerMsg = discord.webhookCalls.at(-1)
    assert.equal(stickerMsg.username, 'Меджиро Палмер')
    assert.equal(stickerMsg.file.name, `${palmerSticker}${roster.sticker('mejiro_palmer', palmerSticker).ext}`)
    assert.ok(stickerMsg.file.data.equals(fs.readFileSync(roster.stickerFile('mejiro_palmer', palmerSticker))))
    assert.equal(discord.reactions.at(-1).emoji, roster.character('mejiro_palmer').reaction)
    clock.t += 5000
    // Чужой стикер нельзя.
    const foreign = Object.keys(roster.character('special_week').stickers).find((n) => !roster.sticker('mejiro_palmer', n))
    await assert.rejects(() => service.tool('mejiro_palmer', 'send_sticker', {sticker: foreign}), /нет стикера/)
    // Переименование любой участницей, архив — только создательницей.
    const renamed = await service.tool('mejiro_palmer', 'rename_group_chat', {title: 'ТУСА В СУББОТУ 🔥 (сбор у скамеек)'})
    assert.equal(renamed.title, 'ТУСА В СУББОТУ 🔥 (сбор у скамеек)')
    assert.ok(discord.modifications.some((m) => m.channelId === created.thread_id && m.name === renamed.title))
    await assert.rejects(() => service.tool('mejiro_palmer', 'archive_group_chat', {}), /только её создатель/)
    const archived = await service.tool('daitaku_helios', 'archive_group_chat', {})
    assert.equal(archived.archived, true)
    assert.equal(service.state.conversations[created.chat_id].status, 'archived')
    assert.ok(discord.modifications.some((m) => m.channelId === created.thread_id && m.archived === true))
    await assert.rejects(() => service.tool('daitaku_helios', 'discord_send_message', {chat_id: created.chat_id, text: 'ещё раз'}), /архиве|архив/)
    assert.equal(service.state.activeChats.daitaku_helios, service.state.general.chatId)

    // Общий чат: все 26 героинь, сообщения идут без thread_id.
    await service.tool('special_week', 'switch_chat', {chat_id: 'общий'})
    await service.tool('special_week', 'discord_send_message', {text: 'Доброе утро, академия!'})
    call = discord.webhookCalls.at(-1)
    assert.equal(call.thread_id, undefined)
    assert.equal(call.username, 'Спешл Уик')
    assert.equal((await kernel.members(service.state.general.chatId)).length, 26)
  } finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
})

test('Приватность: закрытая группа по умолчанию, посторонним не видны название, список и история', async () => {
  const {service, kernel, discord, clock, dir} = await makeService()
  try {
    await service.setupServer({guildId: discord.guildId})
    const userA = {id: '777777777777777777', username: 'aki', global_name: 'Аки'}
    const userB = {id: '666666666666666666', username: 'mika', global_name: 'Мика'}
    assert.equal((await issueAndLink(service, userA, 'trainer_aki', clock)).ok, true)
    assert.equal((await issueAndLink(service, userB, 'trainer_mika', clock)).ok, true)

    const closed = await service.tool('daitaku_helios', 'create_group_chat', {title: 'Секретная тренировка', members: ['mejiro_palmer']})
    assert.equal(service.state.conversations[closed.chat_id].access, 'invite', 'по умолчанию группа invitation-only')
    assert.equal(service.state.conversations[closed.chat_id].access === 'open', false)
    await service.tool('mejiro_palmer', 'accept_invitation', {})
    clock.t += 3000
    await service.tool('daitaku_helios', 'discord_send_message', {text: 'Только для своих: собираемся у скамеек'})
    assert.equal(kernel.history(closed.chat_id).length, 1)

    // /chat не показывает постороннему закрытую беседу и её название.
    const panel = await command(service, userA, 'chat')
    assert.equal(panel.ok, true)
    const panelPayload = lastReply(discord)
    assert.ok(!panelPayload.content.includes('Секретная тренировка'))
    assert.ok(!buttonsOf(panelPayload).some((b) => b.custom_id.includes(closed.chat_id)), 'закрытая беседа скрыта из /chat')
    assert.ok(buttonsOf(panelPayload).every((b) => b.custom_id.includes(service.state.general.chatId)))
    assert.ok(panelPayload.components.length <= 5)
    assert.ok(panelPayload.components.every((row) => row.components.length <= 5))

    // /join по названию, chat_id и id ветки: одинаковый отказ без утечки названия.
    for (const query of ['Секретная тренировка', closed.chat_id, closed.thread_id]) {
      clock.t += 2000
      const joined = await command(service, userA, 'join', [{name: 'chat', value: query}])
      assert.equal(joined.ok, false)
      assert.ok(!JSON.stringify(joined).includes('Секретная тренировка'))
      assert.ok(!lastReply(discord).content.includes('Секретная тренировка'))
    }

    // Сообщение в закрытую ветку без приглашения не доходит ни до ядра, ни до участников.
    clock.t += 3000
    const incoming = await service.simulateIncomingPlayer({discordUserId: userA.id, username: 'Аки', channelId: closed.thread_id, text: 'Пустите меня', messageId: 'm-closed-deny'})
    assert.equal(incoming.denied, 'not-member')
    // Подделанная кнопка входа тоже не даёт доступ и не раскрывает название.
    const forged = await service.handleComponent(`mesh:chat:join:${closed.chat_id}`, userA.id, 'Аки')
    assert.equal(forged.ok, false)
    assert.ok(!forged.message.includes('Секретная тренировка'))
    assert.match(forged.message, /не найдена или недоступна/)

    assert.ok(!(await kernel.members(closed.chat_id)).includes('trainer_aki'))
    assert.ok(!discord.threadMembers.get(closed.thread_id).has(userA.id))
    assert.equal(kernel.history(closed.chat_id).length, 1, 'история не пополнилась')
    const deniedDm = discord.channelMessages.find((m) => m.channel_id?.startsWith('dm-') && m.content.includes('закрыта'))
    assert.ok(deniedDm)
    assert.ok(!deniedDm.content.includes('Секретная тренировка'), 'даже в отказе нет названия')

    // Второй тренер тоже ничего не видит; его /chat содержит только общий канал.
    clock.t += 2000
    await command(service, userB, 'chat')
    const panelB = lastReply(discord)
    assert.ok(!JSON.stringify(panelB).includes('Секретная тренировка'))
    assert.ok(!buttonsOf(panelB).some((b) => b.custom_id.includes(closed.chat_id)))

    // Героиня-посторонняя тоже не видит название, состав и историю.
    for (const call of [
      () => service.tool('daiichi_ruby', 'get_unread_messages', {chat_id: closed.chat_id}),
      () => service.tool('daiichi_ruby', 'get_chat_members', {chat_id: closed.chat_id}),
      () => service.tool('daiichi_ruby', 'discord_send_message', {chat_id: closed.chat_id, text: 'Подслушаю'}),
      () => service.tool('daiichi_ruby', 'switch_chat', {chat_id: 'Секретная тренировка'}),
    ]) {
      await assert.rejects(call, (error) => {
        assert.match(error.message, /Беседа не найдена или недоступна/)
        assert.ok(!error.message.includes('Секретная тренировка'))
        return true
      })
    }
  } finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
})

test('Приглашение игроку: адресат, срок, отказ, повтор, параллельное согласие и отзыв', async () => {
  const {service, kernel, discord, clock, dir} = await makeService()
  try {
    await service.setupServer({guildId: discord.guildId})
    const userA = {id: '777777777777777777', username: 'aki', global_name: 'Аки'}
    const userB = {id: '666666666666666666', username: 'mika', global_name: 'Мика'}
    await issueAndLink(service, userA, 'trainer_aki', clock)
    await issueAndLink(service, userB, 'trainer_mika', clock)

    const closed = await service.tool('daitaku_helios', 'create_group_chat', {title: 'Тренировка у скамеек', members: ['mejiro_palmer']})
    await service.tool('mejiro_palmer', 'accept_invitation', {})
    const beforeHistory = kernel.history(closed.chat_id).length

    // ── Адресное приглашение игроку A ───────────────────────────────────────
    const inv1 = await service.tool('daitaku_helios', 'invite_player', {chat_id: closed.chat_id, trainer: 'trainer_aki'})
    const stored1 = service.state.invites[inv1.invitation_id]
    assert.equal(stored1.targetDiscordId, userA.id, 'приглашение привязано к аккаунту адресата')
    const dm1 = dmForInvite(discord, inv1.invitation_id)
    assert.ok(dm1, 'приглашение отправлено в ЛС с кнопками')
    assert.ok(dm1.content.includes('Тренировка у скамеек'))
    assert.ok(!discord.channelMessages.some((m) => m.channel_id === discord.generalChannelId && m.content.includes('Тренировка у скамеек')), 'название закрытой беседы не публикуется в #общий')
    const accept1 = buttonIdFor(dm1, inv1.invitation_id, 'Принять')
    const decline1 = buttonIdFor(dm1, inv1.invitation_id, 'Отклонить')

    // Чужой аккаунт (другой тренер) не может принять приглашение A.
    const wrong = await component(service, userB, accept1)
    assert.equal(wrong.ok, false)
    assert.equal(service.state.invites[inv1.invitation_id].status, 'pending')
    assert.ok(!(await kernel.members(closed.chat_id)).includes('trainer_aki'))
    assert.ok(!(await kernel.members(closed.chat_id)).includes('trainer_mika'))
    assert.ok(!discord.threadMembers.get(closed.thread_id).has(userA.id))
    assert.ok(!discord.threadMembers.get(closed.thread_id).has(userB.id))
    assert.ok(!JSON.stringify(wrong).includes('Тренировка у скамеек'))

    // Повторное приглашение того же тренера в ту же беседу не создаёт дубль.
    await assert.rejects(() => service.tool('daitaku_helios', 'invite_player', {chat_id: closed.chat_id, trainer: 'trainer_aki'}), /уже отправлено/)

    // /chat приглашённого показывает кнопку «Принять: <название>», но не «Войти».
    clock.t += 2000
    await command(service, userA, 'chat')
    const invitedPanel = lastReply(discord)
    const acceptPanel = buttonsOf(invitedPanel).find((b) => b.custom_id === `mesh:invite:accept:${inv1.invitation_id}`)
    assert.ok(acceptPanel)
    assert.match(acceptPanel.label, /^Принять:/)
    assert.ok(!buttonsOf(invitedPanel).some((b) => b.custom_id === `mesh:chat:join:${closed.chat_id}`), 'в закрытую беседу нет кнопки свободного входа')
    // У B панель по-прежнему без названия.
    clock.t += 2000
    await command(service, userB, 'chat')
    assert.ok(!JSON.stringify(lastReply(discord)).includes('Тренировка у скамеек'))

    // Отказ: приглашение закрывается, доступа нет.
    const declined = await component(service, userA, decline1)
    assert.equal(declined.ok, true)
    assert.equal(service.state.invites[inv1.invitation_id].status, 'declined')
    assert.ok(!(await kernel.members(closed.chat_id)).includes('trainer_aki'))
    assert.ok(!discord.threadMembers.get(closed.thread_id).has(userA.id))
    const afterDecline = await component(service, userA, accept1)
    assert.equal(afterDecline.ok, false)

    // ── Срок приглашения истёк ──────────────────────────────────────────────
    const invExpired = await service.tool('daitaku_helios', 'invite_player', {chat_id: closed.chat_id, trainer: 'trainer_aki'})
    const dmExpired = dmForInvite(discord, invExpired.invitation_id)
    const acceptExpired = buttonIdFor(dmExpired, invExpired.invitation_id, 'Принять')
    clock.t += 25 * 60 * 60 * 1000
    const expiredClick = await component(service, userA, acceptExpired)
    assert.equal(expiredClick.ok, false)
    assert.equal(service.state.invites[invExpired.invitation_id].status, 'expired')
    assert.ok(!(await kernel.members(closed.chat_id)).includes('trainer_aki'))
    assert.ok(!discord.threadMembers.get(closed.thread_id).has(userA.id))

    // ── Успешное принятие и повторное нажатие ───────────────────────────────
    const inv2 = await service.tool('daitaku_helios', 'invite_player', {chat_id: closed.chat_id, trainer: 'trainer_aki'})
    const dm2 = dmForInvite(discord, inv2.invitation_id)
    const accept2 = buttonIdFor(dm2, inv2.invitation_id, 'Принять')
    const accepted = await component(service, userA, accept2)
    assert.equal(accepted.ok, true)
    assert.equal(service.state.invites[inv2.invitation_id].status, 'accepted')
    assert.ok((await kernel.members(closed.chat_id)).includes('trainer_aki'))
    assert.ok(discord.threadMembers.get(closed.thread_id).has(userA.id))
    assert.equal(service.state.activeChats.trainer_aki, closed.chat_id)
    assert.equal(kernel.history(closed.chat_id).length, beforeHistory)

    const repeat = await component(service, userA, accept2)
    assert.equal(repeat.ok, true, 'повторное нажатие идемпотентно')
    assert.equal(repeat.already, true)
    const membersAfter = await kernel.members(closed.chat_id)
    assert.equal(membersAfter.filter((id) => id === 'trainer_aki').length, 1)
    assert.equal([...discord.threadMembers.get(closed.thread_id)].filter((id) => id === userA.id).length, 1)
    assert.equal(service.state.invites[inv2.invitation_id].status, 'accepted')

    // Теперь сообщение в ветке проходит в Kazusa как byPlayer.
    clock.t += 5000
    const incoming = await service.simulateIncomingPlayer({discordUserId: userA.id, username: 'Аки', channelId: closed.thread_id, text: 'Можно с вами на тренировку?', messageId: 'm-accepted'})
    assert.equal(incoming.ok, true)
    assert.equal(kernel.history(closed.chat_id).length, beforeHistory + 1)
    const last = kernel.history(closed.chat_id).at(-1)
    assert.equal(last.byPlayer, true)
    assert.equal(last.sender, 'trainer_aki')
    assert.equal(last.text, 'Можно с вами на тренировку?')
    // Реплика тренера не дублируется вебхуком.
    const callsBefore = discord.webhookCalls.length
    await service.onKernelMessage({chatId: closed.chat_id, sender: 'trainer_aki', senderName: 'Аки', text: 'дубль', byPlayer: true})
    assert.equal(discord.webhookCalls.length, callsBefore)

    // /chat принявшего показывает «Выйти: <название>».
    clock.t += 2000
    await command(service, userA, 'chat')
    assert.ok(buttonsOf(lastReply(discord)).some((b) => b.custom_id === `mesh:chat:leave:${closed.chat_id}` && /Выйти/.test(b.label)))

    // ── Параллельное принятие одного приглашения ────────────────────────────
    const parallel = await service.tool('daitaku_helios', 'create_group_chat', {title: 'Параллельная беседа'})
    const inv3 = await service.tool('daitaku_helios', 'invite_player', {chat_id: parallel.chat_id, trainer: 'trainer_aki'})
    const dm3 = dmForInvite(discord, inv3.invitation_id)
    const accept3 = buttonIdFor(dm3, inv3.invitation_id, 'Принять')
    const [r1, r2] = await Promise.all([service.handleComponent(accept3, userA.id, 'Аки'), service.handleComponent(accept3, userA.id, 'Аки')])
    assert.equal(r1.ok, true)
    assert.equal(r2.ok, true)
    assert.equal([r1, r2].filter((r) => r.already === true).length, 1, 'ровно один вызов добавляет, второй идемпотентен')
    assert.equal((await kernel.members(parallel.chat_id)).filter((id) => id === 'trainer_aki').length, 1)
    assert.equal([...discord.threadMembers.get(parallel.thread_id)].filter((id) => id === userA.id).length, 1)
    assert.equal(service.state.invites[inv3.invitation_id].status, 'accepted')

    // ── Архив отзывает ожидающие приглашения ────────────────────────────────
    const toArchive = await service.tool('daitaku_helios', 'create_group_chat', {title: 'Скоро в архив'})
    const invArch = await service.tool('daitaku_helios', 'invite_player', {chat_id: toArchive.chat_id, trainer: 'trainer_aki'})
    const dmArch = dmForInvite(discord, invArch.invitation_id)
    const acceptArch = buttonIdFor(dmArch, invArch.invitation_id, 'Принять')
    await service.tool('daitaku_helios', 'archive_group_chat', {chat_id: toArchive.chat_id})
    assert.equal(service.state.invites[invArch.invitation_id].status, 'revoked')
    const archClick = await component(service, userA, acceptArch)
    assert.equal(archClick.ok, false)
    assert.ok(!discord.threadMembers.get(toArchive.thread_id).has(userA.id))

    // ── /unlink отзывает доступ везде и снимает привязку ────────────────────
    const openInvite = await service.tool('daitaku_helios', 'create_group_chat', {title: 'Ещё приглашение'})
    const invPending = await service.tool('daitaku_helios', 'invite_player', {chat_id: openInvite.chat_id, trainer: 'trainer_aki'})
    const unlinked = await command(service, userA, 'unlink')
    assert.equal(unlinked.ok, true)
    assert.equal(service.trainerForDiscord(userA.id), undefined)
    assert.ok(!(await kernel.members(closed.chat_id)).includes('trainer_aki'))
    assert.ok(!(await kernel.members(parallel.chat_id)).includes('trainer_aki'))
    assert.ok(!discord.threadMembers.get(closed.thread_id).has(userA.id))
    assert.ok(!discord.threadMembers.get(parallel.thread_id).has(userA.id))
    assert.equal(service.state.invites[invPending.invitation_id].status, 'revoked')
    assert.equal(service.state.activeChats.trainer_aki, undefined)
    clock.t += 5000
    const afterUnlink = await service.simulateIncomingPlayer({discordUserId: userA.id, username: 'Аки', channelId: closed.thread_id, text: 'Я всё ещё тут?', messageId: 'm-after-unlink'})
    assert.equal(afterUnlink.ignored, 'unlinked')
  } finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
})

test('Тренеры: явно открытая группа, /join по приглашению, смена аккаунта и защита секретов', async () => {
  const {service, kernel, discord, clock, dir} = await makeService({
    config: {limits: {createPerHour: 10, createPerDay: 20, ownedActive: 10}},
  })
  try {
    await service.setupServer({guildId: discord.guildId})
    const userA = {id: '777777777777777777', username: 'aki', global_name: 'Аки'}
    const userB = {id: '666666666666666666', username: 'mika', global_name: 'Мика'}
    await issueAndLink(service, userA, 'trainer_aki', clock)
    await issueAndLink(service, userB, 'trainer_mika', clock)

    // ── Явно открытая группа (создана героиней) ─────────────────────────────
    const open = await service.tool('daitaku_helios', 'create_group_chat', {title: 'Открытая линейка', open: true})
    assert.equal(service.state.conversations[open.chat_id].access, 'open')
    // /chat показывает открытую группу обоим тренерам с кнопкой «Войти».
    await command(service, userA, 'chat')
    const openPanel = lastReply(discord)
    assert.ok(buttonsOf(openPanel).some((b) => b.custom_id === `mesh:chat:join:${open.chat_id}` && /^Войти/.test(b.label)))
    assert.ok(buttonsOf(openPanel).some((b) => /Войти: Открытая линейка/.test(b.label)))
    // Вход кнопкой для B (без приглашения).
    const clicked = await component(service, userB, `mesh:chat:join:${open.chat_id}`)
    assert.equal(clicked.ok, true)
    assert.ok((await kernel.members(open.chat_id)).includes('trainer_mika'))
    assert.ok(discord.threadMembers.get(open.thread_id).has(userB.id))
    // Вход командой /join по названию для A (без приглашения).
    const joinedCmd = await command(service, userA, 'join', [{name: 'chat', value: 'Открытая линейка'}])
    assert.equal(joinedCmd.ok, true)
    assert.ok((await kernel.members(open.chat_id)).includes('trainer_aki'))
    assert.ok(discord.threadMembers.get(open.thread_id).has(userA.id))
    // И сообщением в ветку открытая группа тоже пускает (автовход).
    const userC = {id: '555555555555555555', username: 'bob', global_name: 'Боб'}
    await issueAndLink(service, userC, 'trainer_bob', clock)
    clock.t += 5000
    const autoOpen = await service.simulateIncomingPlayer({discordUserId: userC.id, username: 'Боб', channelId: open.thread_id, text: 'Я тоже на линейку', messageId: 'm-open-auto'})
    assert.equal(autoOpen.ok, true)
    assert.ok((await kernel.members(open.chat_id)).includes('trainer_bob'))
    assert.ok(discord.threadMembers.get(open.thread_id).has(userC.id))

    // ── Тренер создаёт свою беседу: закрытую и явно открытую ────────────────
    await command(service, userA, 'chat')
    const made = await command(service, userA, 'newchat', [{name: 'title', value: 'Тренерская беседа'}, {name: 'members', value: 'Спешл Уик'}])
    assert.equal(made.ok, true)
    assert.equal(made.access, 'invite')
    assert.equal((await service.handleInteraction({id: 'i-open-new', token: 't-open-new', type: 2, data: {name: 'newchat', options: [{name: 'title', value: 'Открытая тренерская'}, {name: 'open', value: true}]}, member: {user: userA}})).access, 'open')
    const madeOpen = Object.values(service.state.conversations).find((c) => c.title === 'Открытая тренерская')
    assert.ok(madeOpen)
    const renamed = await command(service, userA, 'rename', [{name: 'chat', value: made.chatId}, {name: 'title', value: 'Тренерская у трека'}])
    assert.equal(renamed.ok, true)
    const archived = await command(service, userA, 'archive', [{name: 'chat', value: made.chatId}])
    assert.equal(archived.ok, true)
    assert.equal(service.state.conversations[made.chatId].status, 'archived')
    assert.equal(kernel.notifications.some((n) => n.actorId === 'special_week' && n.chatId === made.chatId && n.title === 'Тренерская беседа'), true)

    // ── Секреты не уходят в Kazusa и не публикуются ─────────────────────────
    clock.t += 5000
    const closed = await service.tool('daitaku_helios', 'create_group_chat', {title: 'Закрытая для секрета'})
    const inv = await service.tool('daitaku_helios', 'invite_player', {chat_id: closed.chat_id, trainer: 'trainer_aki'})
    const dm = dmForInvite(discord, inv.invitation_id)
    await component(service, userA, buttonIdFor(dm, inv.invitation_id, 'Принять'))
    clock.t += 5000
    await service.simulateIncomingPlayer({discordUserId: userA.id, username: 'Аки', channelId: closed.thread_id, text: 'Обычное сообщение', messageId: 'm-before-secret'})
    const secret = `sk-${'a'.repeat(24)}`
    clock.t += 5000
    const blocked = await service.simulateIncomingPlayer({discordUserId: userA.id, username: 'Аки', channelId: closed.thread_id, text: secret, messageId: 'm-secret'})
    assert.equal(blocked.blocked, 'secret')
    assert.equal(kernel.history(closed.chat_id).at(-1).text, 'Обычное сообщение')
    assert.equal(service.stats.blockedSecrets, 1)
    await assert.rejects(() => service.tool('daitaku_helios', 'discord_send_message', {chat_id: closed.chat_id, text: secret}), /секрет|токен/)

    // ── Смена Discord-аккаунта у тренера: старый доступ и приглашения отозваны ──
    const oldClosed = await service.tool('daitaku_helios', 'create_group_chat', {title: 'До смены аккаунта'})
    const invOld = await service.tool('daitaku_helios', 'invite_player', {chat_id: oldClosed.chat_id, trainer: 'trainer_aki'})
    const dmOld = dmForInvite(discord, invOld.invitation_id)
    const acceptOld = buttonIdFor(dmOld, invOld.invitation_id, 'Принять')
    assert.equal((await component(service, userA, acceptOld)).ok, true)
    // Ещё одно pending-приглашение на старый аккаунт.
    const pendingChat = await service.tool('daitaku_helios', 'create_group_chat', {title: 'Ожидающее приглашение'})
    const pendingInv = await service.tool('daitaku_helios', 'invite_player', {chat_id: pendingChat.chat_id, trainer: 'trainer_aki'})
    const dmPending = dmForInvite(discord, pendingInv.invitation_id)
    const acceptPending = buttonIdFor(dmPending, pendingInv.invitation_id, 'Принять')
    assert.ok(dmPending)
    // Тот же тренер привязывается к новому аккаунту B.
    const relink = await issueAndLink(service, userB, 'trainer_aki', clock)
    assert.equal(relink.ok, true)
    assert.equal(service.trainerForDiscord(userA.id), undefined, 'старый аккаунт отвязан')
    assert.equal(service.trainerForDiscord(userB.id), 'trainer_aki')
    assert.ok(!(await kernel.members(oldClosed.chat_id)).includes('trainer_aki'))
    assert.ok(!discord.threadMembers.get(oldClosed.thread_id).has(userA.id))
    assert.ok(!discord.threadMembers.get(oldClosed.thread_id).has(userB.id), 'новый аккаунт не наследует закрытую беседу')
    assert.equal(service.state.invites[pendingInv.invitation_id].status, 'revoked')
    // Старый аккаунт больше не тренер; его кнопка не работает.
    const oldClick = await component(service, userA, acceptPending)
    assert.equal(oldClick.ok, false)
    assert.ok(!(await kernel.members(pendingChat.chat_id)).includes('trainer_aki'))
    // Новый аккаунт не может войти в старую закрытую беседу и не видит её название.
    const newJoin = await command(service, userB, 'join', [{name: 'chat', value: oldClosed.chat_id}])
    assert.equal(newJoin.ok, false)
    assert.ok(!JSON.stringify(newJoin).includes('До смены аккаунта'))
    clock.t += 2000
    await command(service, userB, 'chat')
    assert.ok(!JSON.stringify(lastReply(discord)).includes('До смены аккаунта'))
    // Новое приглашение на B открывает доступ.
    const invNew = await service.tool('daitaku_helios', 'invite_player', {chat_id: oldClosed.chat_id, trainer: 'trainer_aki'})
    assert.equal(service.state.invites[invNew.invitation_id].targetDiscordId, userB.id)
    const dmNew = dmForInvite(discord, invNew.invitation_id)
    assert.equal((await component(service, userB, buttonIdFor(dmNew, invNew.invitation_id, 'Принять'))).ok, true)
    assert.ok(discord.threadMembers.get(oldClosed.thread_id).has(userB.id))
    assert.ok(!discord.threadMembers.get(oldClosed.thread_id).has(userA.id))

    // ── /newchat с open boolean в настоящем Discord-значении true ───────────
    clock.t += 3000
    const bobChat = await command(service, {id: '555555555555555555', username: 'bob', global_name: 'Боб'}, 'newchat', [{name: 'title', value: 'Открытая Боба'}, {name: 'open', value: true}])
    assert.equal(bobChat.ok, true)
    assert.equal(service.state.conversations[bobChat.chatId].access, 'open')

    // При закрытой регистрации непривязанный пользователь не попадает в Kazusa.
    service.config.autoTrainer = false
    const stranger = {id: '888888888888888888', username: 'stranger'}
    clock.t += 5000
    const res = await service.simulateIncomingPlayer({discordUserId: stranger.id, username: 'stranger', text: 'Привет', messageId: 'm-stranger'})
    assert.equal(res.ignored, 'unlinked')
    assert.ok(discord.channelMessages.some((m) => m.content.includes('привяжите Discord') || m.content.includes('привяжите')))
  } finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
})

test('Миграция старого состояния: группы без access становятся invitation-only, приглашения привязываются к аккаунту', async () => {
  const dir = tempDir()
  try {
    const statePath = path.join(dir, 'state.json')
    const raw = {
      version: 1,
      guildId: '100000000000000001',
      channelId: '400000000000000001',
      general: {chatId: 'group:general', title: 'общий'},
      conversations: {
        'group:old': {chatId: 'group:old', kind: 'group', title: 'Старая группа', ownerId: 'daitaku_helios', threadId: 'thread-old', status: 'open', createdAt: 1},
      },
      invites: {
        inv_keep: {id: 'inv_keep', chatId: 'group:old', kind: 'player', targetId: 'trainer_aki', invitedBy: 'daitaku_helios', status: 'pending', createdAt: 1, expiresAt: Date.now() + 3_600_000},
        inv_orphan: {id: 'inv_orphan', chatId: 'group:old', kind: 'player', targetId: 'trainer_mika', invitedBy: 'daitaku_helios', status: 'pending', createdAt: 1, expiresAt: Date.now() + 3_600_000},
      },
      links: {discordToTrainer: {'777777777777777777': 'trainer_aki'}, trainerToDiscord: {trainer_aki: '777777777777777777'}, names: {trainer_aki: 'Аки'}},
      activeChats: {},
      activity: {},
      counters: {},
    }
    fs.mkdirSync(dir, {recursive: true})
    fs.writeFileSync(statePath, JSON.stringify(raw))
    const store = new JsonStateStore(statePath)
    const loaded = store.load()
    assert.equal(loaded.version, 2)
    assert.equal(loaded.conversations['group:old'].access, 'invite', 'старая группа без access → invitation-only')
    const kernel = new FakeKernel()
    const discord = new FakeDiscord({permissions: ALL_PERMS.toString()})
    const service = new DiscordMeshService({config: {channelId: discord.generalChannelId, guildId: discord.guildId}, roster, kernel, discord, statePath, linkCodesPath: path.join(dir, 'links.json')})
    await service.init()
    assert.equal(service.state.conversations['group:old'].access, 'invite')
    assert.equal(service.state.invites.inv_keep.targetDiscordId, '777777777777777777', 'старое приглашение привязано к аккаунту тренера')
    assert.equal(service.state.invites.inv_orphan.status, 'revoked', 'приглашение без привязанного аккаунта отозвано')
    assert.equal(service.state.invites.inv_orphan.targetDiscordId, undefined)
    // Явно помеченная open сохраняется.
    service.state.conversations['group:open'] = {chatId: 'group:open', kind: 'group', title: 'Явно открытая', ownerId: 'daitaku_helios', threadId: 'thread-open', status: 'open', access: 'open'}
    fs.writeFileSync(statePath, JSON.stringify(service.state))
    const reloaded = new JsonStateStore(statePath).load()
    assert.equal(reloaded.conversations['group:old'].access, 'invite')
    assert.equal(reloaded.conversations['group:open'].access, 'open')
  } finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
})

test('Сервис: лимиты групп и приглашений, резервная публикация вебхука, отсутствие прав', async () => {
  const {service, kernel, discord, clock, dir} = await makeService({
    config: {limits: {createPerHour: 1, createPerDay: 2, ownedActive: 1, invitesPerHour: 1, pendingPerInvitee: 1, maxGroupMembers: 3, maxActiveGroups: 5}},
  })
  try {
    await service.setupServer({guildId: discord.guildId})
    const first = await service.tool('daitaku_helios', 'create_group_chat', {title: 'Первая', members: ['mejiro_palmer', 'daiichi_ruby']})
    assert.equal(first.invited.length, 1, 'лимит приглашений — 1 в час')
    await assert.rejects(() => service.tool('daitaku_helios', 'create_group_chat', {title: 'Вторая'}), /Лимит/)
    // Лимит ожидающих приглашений у получателя.
    const other = await service.tool('special_week', 'create_group_chat', {title: 'Беседа Спе'})
    await service.tool('special_week', 'invite_character', {chat_id: other.chat_id, character: 'daiichi_ruby'})
    // invitesPerHour=1 у Спе уже исчерпан, поэтому проверяем лимит получателя через другого приглашающего.
    const another = await service.tool('silence_suzuka', 'create_group_chat', {title: 'Беседа Сузуки'})
    await assert.rejects(() => service.tool('silence_suzuka', 'invite_character', {chat_id: another.chat_id, character: 'daiichi_ruby'}), /ожидающих приглашений|Лимит/)

    // Резервная публикация, если вебхук не может писать в приватную ветку.
    await service.tool('daitaku_helios', 'discord_send_message', {text: 'Обычная публикация'})
    clock.t += 3000
    discord.failThreadWebhook = {status: 403, message: 'Cannot execute webhook in thread'}
    await service.tool('daitaku_helios', 'discord_send_message', {text: 'Резервная публикация'})
    assert.equal(service.stats.fallbackPosts, 1)
    assert.ok(discord.channelMessages.some((m) => m.content.includes('**Дайтаку Гелиос** · Резервная публикация')))
    discord.failThreadWebhook = null

    // Чужие инструменты и не-героини запрещены.
    await assert.rejects(() => service.tool('daitaku_helios', 'eval', {}), /не разрешён/)
    await assert.rejects(() => service.tool('trainer_aki', 'discord_send_message', {text: 'я не героиня'}), /только героиням/)
  } finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
})

test('Setup: отсутствие прав перечисляется без Administrator', async () => {
  const dir = tempDir()
  const discord = new FakeDiscord({permissions: '0'})
  const service = new DiscordMeshService({
    config: {channelId: discord.generalChannelId, guildId: discord.guildId},
    roster, kernel: new FakeKernel(), discord,
    statePath: path.join(dir, 'state.json'), linkCodesPath: path.join(dir, 'links.json'),
  })
  try {
    await assert.rejects(() => service.setupServer({guildId: discord.guildId}), (error) => {
      assert.match(error.message, /не хватает прав/)
      assert.match(error.message, /ManageChannels/)
      return true
    })
    // Если категория и канал уже созданы вручную, ManageChannels не нужен,
    // но остальные минимальные права всё ещё обязательны.
    await assert.rejects(() => service.setupServer({guildId: discord.guildId, categoryId: 'cat', channelId: discord.generalChannelId}), /не хватает прав/)
  } finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
})

test('Рестарт: сервис переиспользует сохранённый общий чат и не создаёт второй', async () => {
  const dir = tempDir()
  try {
    const statePath = path.join(dir, 'state.json')
    const linkCodesPath = path.join(dir, 'links.json')
    const k1 = new FakeKernel()
    const d1 = new FakeDiscord({permissions: ALL_PERMS.toString()})
    const s1 = new DiscordMeshService({config: {channelId: d1.generalChannelId, guildId: d1.guildId}, roster, kernel: k1, discord: d1, statePath, linkCodesPath})
    await s1.init()
    const generalId = s1.state.general.chatId
    assert.ok(generalId)
    const k2 = new FakeKernel()
    const d2 = new FakeDiscord({permissions: ALL_PERMS.toString()})
    const s2 = new DiscordMeshService({config: {channelId: d2.generalChannelId, guildId: d2.guildId}, roster, kernel: k2, discord: d2, statePath, linkCodesPath})
    await s2.init()
    assert.equal(s2.state.general.chatId, generalId)
    assert.equal(k2.generalId, generalId)
    assert.equal(k2.chats.size, 1)
    assert.equal((await k2.members(generalId)).length, 26)
  } finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
})

test('Совместимость с планами кампуса: группа — не личный чат, тренер — только byPlayer', () => {
  const people = new Map([['special_week', 'Спешл Уик'], ['silence_suzuka', 'Сайленс Сузука']])
  const notices = []
  const io = {
    title: (id) => id === 'yard' ? 'Двор трёх богинь' : undefined,
    placeId: (title) => title === 'Двор трёх богинь' ? 'yard' : undefined,
  }
  const plans = sharedPlans(io, people, (...args) => notices.push(args))
  const base = {
    sequence: 1,
    timestamp: Date.parse('2026-04-06T07:00:00Z'),
    params: {text: 'После занятий? #встреча 06.04 15:00 yard 30', type: 'speech'},
    byPlayer: false,
  }
  // Группа Mesh даже из двух участников — не direct-чат и не даёт плана.
  assert.equal(plans.parse({...base, chatId: 'group:mesh-two', sender: 'special_week', audience: ['special_week', 'silence_suzuka']}), undefined)
  // Тренер без серверного byPlayer не может инициировать план.
  assert.equal(plans.parse({...base, chatId: 'direct:x', sender: 'trainer_aki', audience: ['trainer_aki', 'special_week'], byPlayer: false}), undefined)
  // Подтверждённый byPlayer в личном чате — принимается.
  const byTrainer = plans.parse({...base, chatId: 'direct:x', sender: 'trainer_aki', audience: ['trainer_aki', 'special_week'], byPlayer: true})
  assert.ok(byTrainer)
  assert.equal(byTrainer.to, 'special_week')
  assert.equal(byTrainer.where, 'yard')
  assert.equal(byTrainer.action, 'встреча')
  // Героиня в личном чате — принимается; группа — нет.
  assert.ok(plans.parse({...base, chatId: 'direct:y', sender: 'special_week', audience: ['special_week', 'silence_suzuka']}))
  assert.equal(plans.parse({...base, chatId: 'group:one', sender: 'special_week', audience: ['special_week', 'silence_suzuka'], byPlayer: false}), undefined)
  assert.equal(notices.length, 0)
})

test('Без publicBaseUrl реплики публикуются без аватарки, стикер и имя работают', async () => {
  const {service, discord, clock, dir} = await makeService({config: {publicBaseUrl: ''}})
  try {
    await service.setupServer({guildId: discord.guildId})
    const chat = await service.tool('daitaku_helios', 'create_group_chat', {title: 'Без аватарок', members: ['mejiro_palmer']})
    await service.tool('mejiro_palmer', 'accept_invitation', {})
    clock.t += 3000
    await service.tool('daitaku_helios', 'discord_send_message', {text: 'Текст без публичного URL'})
    const textMsg = discord.webhookCalls.at(-1)
    assert.equal(textMsg.username, 'Дайтаку Гелиос')
    assert.equal(textMsg.avatar_url, undefined)
    assert.equal(textMsg.content, 'Текст без публичного URL')
    assert.equal(textMsg.thread_id, chat.thread_id)
    clock.t += 3000
    const sticker = Object.keys(roster.character('mejiro_palmer').stickers)[0]
    await service.tool('mejiro_palmer', 'send_sticker', {sticker})
    const stickerMsg = discord.webhookCalls.at(-1)
    assert.equal(stickerMsg.avatar_url, undefined)
    assert.equal(stickerMsg.username, 'Меджиро Палмер')
    assert.ok(stickerMsg.file.data.length > 0)
  } finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
})

test('Сервер аватарок отдаёт только avatar.png из workspaces', async () => {
  const server = await startAssetServer({roster, port: 0, host: '127.0.0.1'})
  try {
    const response = await fetch(`${server.url}/avatars/special_week.png`)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'image/png')
    const received = Buffer.from(await response.arrayBuffer())
    assert.ok(received.equals(fs.readFileSync(roster.character('special_week').avatarFile)))
    for (const bad of ['/avatars/unknown.png', '/avatars/special_week', '/data/characters.json', '/avatars/%2e%2e%2fdata%2fcharacters.json']) {
      const res = await fetch(`${server.url}${bad}`)
      assert.equal(res.status, 404, bad)
    }
  } finally {
    await server.close()
  }
})

test('Состояние и коды привязки: атомарное сохранение, одноразовость, истечение', async () => {
  const dir = tempDir()
  try {
    const statePath = path.join(dir, 'nested', 'state.json')
    const store = new JsonStateStore(statePath)
    const state = store.load()
    assert.deepEqual(state, emptyState())
    state.guildId = '100000000000000001'
    await store.save()
    assert.equal(JSON.parse(fs.readFileSync(statePath, 'utf8')).guildId, '100000000000000001')
    if (process.platform !== 'win32') assert.equal((fs.statSync(statePath).mode & 0o777) & 0o077, 0)
    const codes = new LinkCodeStore(path.join(dir, 'links.json'))
    const issued = await codes.issue('trainer_aki', {now: 1000, code: 'ABCD2345'})
    assert.equal(issued.code, 'ABCD2345')
    assert.deepEqual(await codes.redeem('abcd2345', {now: 2000}), {ok: true, trainerId: 'trainer_aki'})
    assert.equal((await codes.redeem('ABCD2345', {now: 3000})).reason, 'used')
    // Параллельное погашение одного кода: успех ровно у одного вызова.
    const race = await codes.issue('trainer_aki', {now: 4000, code: 'RACE2345'})
    const results = await Promise.all([codes.redeem(race.code, {now: 5000}), codes.redeem(race.code, {now: 5000}), codes.redeem(race.code, {now: 5000})])
    assert.equal(results.filter((r) => r.ok).length, 1)
    assert.equal(results.filter((r) => r.reason === 'used').length, 2)
    const issued2 = await codes.issue('trainer_aki', {now: 1000})
    assert.equal((await codes.redeem(issued2.code, {now: 1000 + 11 * 60 * 1000})).reason, 'expired')
    assert.equal((await codes.redeem('bad', {now: 1000})).reason, 'invalid')
    assert.equal(TOOL_NAMES.length, 13)
  } finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
})

test('1.4 · персональный тренер без кода, роль, перезапуск, выход и защита чужого имени',async t=>{
  const {service,discord,kernel,clock,dir}=await makeService()
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const user={id:'787878787878787878',username:'Саша'}
  const lines=[]
  kernel.onPlayer=({line})=>lines.push(line)
  const send=(svc,id)=>svc.simulateIncomingPlayer({discordUserId:id,username:'Саша',text:'Привет!',messageId:'m'+clock.t++})
  const first=await send(service,user.id)
  assert.match(first.trainerId,/^trainer_mesh_/)
  assert.equal(lines[0].byPlayer,true)
  assert.equal(lines[0].senderName,'Саша · тренер')
  assert.notEqual((await send(service,'898989898989898989')).trainerId,first.trainerId)
  await assert.rejects(service.resolveTrainerForInvite('Саша'),/Несколько/)
  assert.equal((await service.resolveTrainerForInvite(first.trainerId)).id,first.trainerId)
  const role=(svc,value,guild_id=discord.guildId)=>svc.handleInteraction({guild_id,id:'i'+clock.t++,token:'mock',type:2,member:{user},data:{name:'role',options:[{name:'as',value}]}})
  assert.equal((await role(service,'trainer_aki')).ok,false)
  assert.equal((await role(service,'character')).ok,false)
  service.config.characterRoles = {[user.id]:{name:'Райс Шауэр',role:'гость'}}
  assert.equal((await role(service,'character')).ok,false)
  service.config.characterRoles[user.id]={name:'Мира Танака',role:'библиотекарь'}
  assert.equal((await role(service,'character')).ok,true)
  assert.equal(service.nameOf(first.trainerId),'Мира Танака · библиотекарь')
  assert.equal((await role(service,'passerby','123456789012345678')).ok,false)
  assert.equal((await role(service,'passerby')).ok,true)
  const {service:again,clock:later}=await makeService({dir,discord,kernel,start:clock.t})
  clock.t+=3000
  assert.equal((await send(again,user.id)).trainerId,first.trainerId)
  assert.equal(lines.at(-1).senderName,'Саша · прохожий')
  await again.revokeLink(user.id)
  later.t+=3000
  clock.t+=3000
  assert.equal((await send(again,user.id)).ignored,'unlinked')
  assert.equal((await role(again,'reporter')).ok,true)
  assert.notEqual(again.trainerForDiscord(user.id),first.trainerId)
})
