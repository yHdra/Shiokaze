// CLI Discord-мессенджера Shiokaze: настройка, коды привязки, проверка, демо.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {loadRoster, rosterSummary} from './discord-mesh/roster.mjs'
import {DiscordMeshService} from './discord-mesh/service.mjs'
import {DiscordRest} from './discord-mesh/client.mjs'
import {FakeKernel} from './discord-mesh/fake-kernel.mjs'
import {FakeDiscord} from './discord-mesh/fake-discord.mjs'
import {LinkCodeStore, JsonStateStore} from './discord-mesh/state.mjs'
import {TOOL_NAMES, requiredPermissions, missingPermissions, permissionBits, isSnowflake} from './discord-mesh/policy.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_CONFIG = path.join(ROOT, '.local', 'discord-mesh.json')

function parseArgs(argv) {
  const opts = {}
  const positional = []
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg.startsWith('--')) {
      const key = arg.slice(2)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) opts[key] = true
      else { opts[key] = next; i += 1 }
    } else positional.push(arg)
  }
  return {positional, opts}
}

function configPaths(configPath) {
  const file = path.resolve(configPath ?? DEFAULT_CONFIG)
  if (!fs.existsSync(file)) throw new Error(`Конфигурация не найдена: ${file}. Скопируйте data/discord-mesh.example.json в .local/discord-mesh.json.`)
  const config = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  const root = config.projectRoot ? path.resolve(path.dirname(file), config.projectRoot) : ROOT
  const statePath = path.resolve(root, config.statePath ?? '.local/discord-mesh/state.json')
  const linkCodesPath = path.resolve(root, config.linkCodesPath ?? '.local/discord-mesh/link-codes.json')
  const localDir = path.resolve(root, '.local')
  for (const [label, value] of [['statePath', statePath], ['linkCodesPath', linkCodesPath]]) {
    if (value !== localDir && !value.startsWith(localDir + path.sep)) {
      throw new Error(`${label} в конфигурации должен находиться внутри .local (секреты вебхука и коды не хранятся в проекте)`)
    }
  }
  return {file, config, root, statePath, linkCodesPath}
}

function tokenFromEnv() {
  return process.env.SHIOKAZE_DISCORD_TOKEN || process.env.DISCORD_TOKEN || ''
}

function printHelp() {
  console.log(`Discord-мессенджер Shiokaze

  node tools/discord-mesh.mjs check [--config .local/discord-mesh.json]
      Проверить реестр 26 героинь, конфигурацию и состояние без сети.

  node tools/discord-mesh.mjs setup [--config ...] --guild <ID> [--category-id <ID>] [--channel-id <ID>]
      Автоматически создать категорию «Академия Трэйсен», канал #общий, вебхук,
      зарегистрировать /link и /chat, проверить минимальные права бота.
      Нужен токен в SHIOKAZE_DISCORD_TOKEN (или DISCORD_TOKEN). Токен не пишется в проект.

  node tools/discord-mesh.mjs link-code <trainer_id> [--config ...]
      Выдать одноразовый код привязки Discord к тренеру (действует 10 минут).

  node tools/discord-mesh.mjs unlink <trainer_id> [--config ...]
      Отвязать Discord от тренера.

  node tools/discord-mesh.mjs status [--config ...]
      Показать состояние бесед и привязок.

  node tools/discord-mesh.mjs demo
      Локальный тестовый прогон без токена и сети: Гелиос создаёт «ТУСА В СУББОТУ 🔥».

Инструменты героинь (${TOOL_NAMES.length}): ${TOOL_NAMES.join(', ')}`)
}

async function cmdCheck(opts) {
  const roster = loadRoster(ROOT)
  const summary = rosterSummary(roster)
  console.log(`Реестр: ${summary.count} героинь, у каждой свой аватар, стикеры, реакция и карточка Kazusa.`)
  let configInfo = 'Конфигурация ещё не создана (нужна для живого запуска, не для теста).'
  if (fs.existsSync(path.resolve(opts.config ?? DEFAULT_CONFIG))) {
    const {file, config, root, statePath} = configPaths(opts.config)
    if (path.resolve(root) !== ROOT && !fs.existsSync(root)) throw new Error(`projectRoot не найден: ${root}`)
    const problems = []
    if (config.guildId && !isSnowflake(String(config.guildId))) problems.push('guildId не похож на ID Discord')
    if (config.publicBaseUrl && !/^https?:\/\//.test(config.publicBaseUrl)) problems.push('publicBaseUrl должен быть http(s) URL')
    if (config.statePath && !String(config.statePath).startsWith('.local')) problems.push('statePath должен лежать в .local (там секреты вебхука)')
    if (problems.length) throw new Error(`Конфигурация ${file}: ${problems.join('; ')}`)
    configInfo = `Конфигурация: ${file}; состояние: ${statePath}`
    if (fs.existsSync(statePath)) {
      const state = new JsonStateStore(statePath).load()
      configInfo += `; бесед: ${Object.keys(state.conversations).length}, привязанных тренеров: ${Object.keys(state.links.trainerToDiscord).length}`
    }
  } else {
    console.log('Подсказка: New-Item -ItemType Directory -Force .local | Out-Null; Copy-Item data/discord-mesh.example.json .local/discord-mesh.json')
  }
  console.log(configInfo)
  const required = requiredPermissions({forSetup: true})
  console.log(`Минимальные права (без Administrator): ${required.join(', ')}`)
  console.log('Проверка OK')
}

async function cmdSetup(opts) {
  const token = tokenFromEnv()
  if (!token) throw new Error('Нет токена. Задайте $env:SHIOKAZE_DISCORD_TOKEN = "..." в текущем окне PowerShell; не записывайте токен в файлы проекта.')
  const guildId = opts.guild ?? configPaths(opts.config).config.guildId
  if (!isSnowflake(String(guildId ?? ''))) throw new Error('Укажите --guild <ID сервера> (или guildId в конфигурации)')
  const {config, root, statePath, linkCodesPath} = configPaths(opts.config)
  const roster = loadRoster(root)
  const discord = new DiscordRest({token})
  const service = new DiscordMeshService({config, roster, kernel: {}, discord, statePath, linkCodesPath, logger: console.warn})
  const result = await service.setupServer({
    guildId: String(guildId),
    categoryName: config.categoryName,
    channelName: config.channelName,
    categoryId: opts['category-id'],
    channelId: opts['channel-id'],
  })
  console.log(JSON.stringify(result, null, 2))
  if (!config.publicBaseUrl) {
    console.warn('Внимание: publicBaseUrl не задан. Имена и стикеры будут работать, но аватарки героинь Discord показывать не сможет: укажите публичный HTTPS-адрес сервера аватарок (assetPort + publicBaseUrl, см. docs/DISCORD-MESH.md, раздел 7).')
  }
  console.log('Готово. Теперь запустите Kazusa с SHIOKAZE_DISCORD_CONFIG=' + configPaths(opts.config).file)
}

async function cmdLinkCode(opts, positional) {
  const trainerId = positional[0]
  if (!/^trainer_[a-z0-9_]{2,24}$/.test(trainerId ?? '')) throw new Error('Укажите trainer_id, например trainer_aki')
  const {config, root, linkCodesPath} = configPaths(opts.config)
  if (Array.isArray(config.allowedTrainerIds) && config.allowedTrainerIds.length && !config.allowedTrainerIds.includes(trainerId)) {
    throw new Error(`Тренер ${trainerId} не входит в allowedTrainerIds`)
  }
  const store = new LinkCodeStore(linkCodesPath)
  const issued = await store.issue(trainerId)
  console.log(`Код для ${trainerId}: ${issued.code}`)
  console.log(`Действует до ${new Date(issued.expiresAt).toLocaleString('ru-RU')} (10 минут). Введите в Discord: /link ${issued.code}`)
}

async function cmdUnlink(opts, positional) {
  const trainerId = positional[0]
  if (!trainerId) throw new Error('Укажите trainer_id')
  const {statePath, root} = configPaths(opts.config)
  const store = new JsonStateStore(statePath)
  const state = store.load()
  const discordId = state.links.trainerToDiscord[trainerId]
  if (!discordId) { console.log(`Тренер ${trainerId} не привязан.`); return }
  delete state.links.trainerToDiscord[trainerId]
  delete state.links.discordToTrainer[discordId]
  await store.save()
  console.log(`Тренер ${trainerId} отвязан от Discord ${discordId}.`)
}

async function cmdStatus(opts) {
  const {statePath} = configPaths(opts.config)
  if (!fs.existsSync(statePath)) { console.log('Состояние ещё не создано.'); return }
  const state = new JsonStateStore(statePath).load()
  const convs = Object.values(state.conversations)
  console.log(`Сервер: ${state.guildId ?? '—'}; канал #общий: ${state.channelId ?? '—'}; вебхук: ${state.webhookId ? 'настроен' : '—'}`)
  console.log(`Бесед: ${convs.length} (открытых ${convs.filter((c) => c.status === 'open').length}); приглашений: ${Object.keys(state.invites).length}`)
  for (const c of convs) console.log(`  • ${c.chatId} «${c.title}» [${c.status}] ветка ${c.threadId ?? '—'}`)
  for (const [trainer, discord] of Object.entries(state.links.trainerToDiscord)) console.log(`  тренер ${trainer} ↔ Discord ${discord}`)
}

function demoRoster() {
  return loadRoster(ROOT)
}

async function cmdDemo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shiokaze-mesh-demo-'))
  let seq = 0
  const now = () => Date.now() + (seq++ * 1000)
  const roster = demoRoster()
  const kernel = new FakeKernel({now: () => now()})
  const discord = new FakeDiscord({
    permissions: permissionBits(requiredPermissions({forSetup: true})).toString(),
  })
  const service = new DiscordMeshService({
    config: {
      publicBaseUrl: 'https://cdn.shiokaze.example',
      channelId: discord.generalChannelId,
      guildId: discord.guildId,
      limits: {createPerHour: 2, createPerDay: 4, ownedActive: 2, invitesPerHour: 5, pendingPerInvitee: 2, maxGroupMembers: 6, maxActiveGroups: 10},
    },
    roster, kernel, discord,
    statePath: path.join(dir, 'state.json'),
    linkCodesPath: path.join(dir, 'links.json'),
    now: () => now(),
  })
  await service.init()
  kernel.setSink((delivery) => service.onKernelMessage(delivery))
  const setup = await service.setupServer({guildId: discord.guildId})
  const lines = []
  const log = (who, text) => { lines.push(`${who}: ${text}`) }

  log('Discord', `Сервер готов: категория «${setup.category.name}», канал #${setup.channel.name}, права: ${setup.permissions.ok ? 'достаточны' : 'нет'}`)
  const created = await service.tool('daitaku_helios', 'create_group_chat', {title: 'ТУСА В СУББОТУ 🔥', members: ['mejiro_palmer', 'daiichi_ruby']})
  log('Гелиос', `создаёт беседу «${created.title}» (${created.chat_id}), приватная ветка ${created.thread_id}`)
  log('Приглашения', `Палмер: ${created.invited[0]?.invitation_id}; Руби: ${created.invited[1]?.invitation_id}`)

  await service.tool('mejiro_palmer', 'accept_invitation', {})
  log('Палмер', 'принимает приглашение')
  await service.tool('daiichi_ruby', 'decline_invitation', {})
  log('Руби', 'отклоняет приглашение')
  let privacy = ''
  try { await service.tool('daiichi_ruby', 'get_unread_messages', {chat_id: created.chat_id}) } catch (error) { privacy = String(error.message) }
  log('Приватность', `Руби не может читать закрытую беседу: ${privacy || 'ОШИБКА'}`)

  await service.tool('daitaku_helios', 'discord_send_message', {text: 'Кто на трек в субботу? 🏇'})
  await service.tool('mejiro_palmer', 'switch_chat', {chat_id: created.chat_id})
  await service.tool('mejiro_palmer', 'discord_send_message', {text: 'Я приду! Разомнёмся перед «Милей ветра».'})
  await service.tool('mejiro_palmer', 'send_sticker', {sticker: roster.character('mejiro_palmer').stickers && Object.keys(roster.character('mejiro_palmer').stickers)[0]})

  // Привязка тренера. Беседа закрытая: нужен адресный инвайт и согласие игрока.
  const userId = '777777777777777777'
  const user = {id: userId, username: 'aki', global_name: 'Аки'}
  const code = await service.linkCodes.issue('trainer_aki', {now: now()})
  const linked = await service.handleInteraction({
    id: 'int-link', token: 'tok',
    type: 2, data: {name: 'link', options: [{name: 'code', value: code.code}]},
    member: {user},
  })
  log('Тренер_Аки', `вводит /link ${code.code}: ${linked.message}`)
  const deniedJoin = await service.handleInteraction({
    id: 'int-join-denied', token: 'tok2', type: 2,
    data: {name: 'join', options: [{name: 'chat', value: created.chat_id}]},
    member: {user},
  })
  log('Приватность', `/join в закрытую беседу без приглашения: отказ (${deniedJoin.error})`)
  const playerInvite = await service.tool('daitaku_helios', 'invite_player', {chat_id: created.chat_id, trainer: 'trainer_aki'})
  const dm = discord.channelMessages.find((m) => (m.components ?? []).some((row) => row.components.some((b) => b.custom_id.includes(playerInvite.invitation_id))))
  log('Гелиос', `приглашает тренера Аки адресно; в ЛС отправлены кнопки «Принять» / «Отклонить»`)
  const acceptId = dm.components[0].components.find((b) => b.label === 'Принять').custom_id
  const accepted = await service.handleInteraction({
    id: 'int-accept', token: 'tok3', type: 3, data: {custom_id: acceptId, component_type: 2}, member: {user},
  })
  log('Тренер_Аки', `нажимает «Принять»: ${accepted.message}`)
  await service.simulateIncomingPlayer({discordUserId: userId, username: 'aki', channelId: created.thread_id, text: 'Можно с вами? Я тоже хочу разобрать последний поворот.'})
  log('Тренер_Аки', 'пишет в приватной ветке: «Можно с вами? Я тоже хочу разобрать последний поворот.»')

  // Ответ Палмер уже как реплика в Kazusa.
  await service.tool('mejiro_palmer', 'discord_send_message', {text: 'Конечно! Встретимся у скамеек в десять.'})

  console.log('=== Демонстрация Discord-мессенджера Shiokaze (локальный режим, без сети) ===')
  for (const line of lines) console.log(line)
  console.log('\n=== Что увидели в Discord ===')
  for (const msg of discord.webhookCalls) {
    const where = msg.thread_id ? `ветка ${msg.thread_id}` : 'канал #общий'
    console.log(`[${where}] ${msg.username}${msg.avatar_url ? ' (аватар)' : ''}: ${msg.content || `[файл ${msg.file?.name}]`}`)
  }
  for (const msg of discord.channelMessages) console.log(`[бот] ${msg.content}`)
  console.log('\n=== Итог ===')
  console.log(`Героинь в реестре: ${roster.ids.length}; вебхук-сообщений: ${discord.webhookCalls.length}; резервных публикаций: ${service.stats.fallbackPosts}`)
  console.log(`Участники беседы в Kazusa: ${(await kernel.members(created.chat_id)).join(', ')}`)
  fs.rmSync(dir, {recursive: true, force: true})
}

const {positional, opts} = parseArgs(process.argv.slice(2))
const command = positional.shift() ?? 'help'
try {
  if (command === 'help' || opts.help) printHelp()
  else if (command === 'check') await cmdCheck(opts)
  else if (command === 'setup') await cmdSetup(opts)
  else if (command === 'link-code') await cmdLinkCode(opts, positional)
  else if (command === 'unlink') await cmdUnlink(opts, positional)
  else if (command === 'status') await cmdStatus(opts)
  else if (command === 'demo') await cmdDemo()
  else { console.error(`Неизвестная команда: ${command}`); printHelp(); process.exitCode = 1 }
} catch (error) {
  console.error(String(error?.message ?? error))
  process.exitCode = 1
}
