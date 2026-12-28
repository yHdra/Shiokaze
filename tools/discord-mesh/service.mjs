// Ядро Discord-мессенджера Shiokaze.
// Один управляющий бот + вебхуки; беседы, приглашения и приватность — здесь,
// сознания и память героинь остаются в Kazusa (kernel).
import fs from 'node:fs'
import {randomBytes} from 'node:crypto'

const roles = new Map([
  ['character','свой персонаж'], ['trainer','тренер'], ['passerby','прохожий'], ['fan','болельщик'],
  ['reporter','корреспондент'], ['photographer','фотограф'], ['student','ученик'],
])
function playerName(raw, role) {
  const name = cleanText(String(raw || 'Игрок'), 40).replace(/[\r\n@<>【】·]/g, ' ')
  assertNoSecret(name, 'Имя')
  return name + ' · ' + (roles.get(role) ?? 'тренер')
}
import path from 'node:path'
import {
  JsonStateStore, LinkCodeStore, newId, newInviteId,
} from './state.mjs'
import {
  TOOL_NAMES, MAX_GROUP_MEMBERS, MAX_ACTIVE_GROUPS, INVITE_TTL_MS, LINK_CODE_TTL_MS, MAX_STICKER_BYTES,
  REQUIRED_RUNTIME_PERMISSIONS, requiredPermissions, missingPermissions, validateTitle, validateMessage, assertNoSecret,
  readableDiscordMessage, isSnowflake, safeWebhookName, cleanText, Permissions, permissionBits,
} from './policy.mjs'
import {LoopGuard, MessageRouter, naturalDelayMs} from './router.mjs'
import {checkChannelPermissions} from './client.mjs'

export const DEFAULT_LIMITS = Object.freeze({
  createPerHour: 3,
  createPerDay: 10,
  ownedActive: 5,
  invitesPerHour: 12,
  pendingPerInvitee: 3,
  maxGroupMembers: 12,
  maxActiveGroups: MAX_ACTIVE_GROUPS,
})

export const DEFAULT_CONFIG = Object.freeze({
  guildId: null,
  categoryName: 'Академия Трэйсен',
  channelName: 'общий',
  channelId: null,
  webhookName: 'Shiokaze',
  publicBaseUrl: '',
  autoArchiveMinutes: 1440,
  maxParallelReplies: 2,
  maxConsecutiveBotMessages: 4,
  maxBotMessagesPerWindow: 12,
  router: {maxResponders: 2, decisionCandidates: 6, threshold: 0.55},
  limits: DEFAULT_LIMITS,
  autoTrainer: true,
  allowedTrainerIds: [],
  trainerNames: {},
  assetPort: 0,
})

const TRAINER_ID = /^trainer_[a-z0-9_]{2,24}$/

function mergeConfig(config = {}) {
  return {
    ...DEFAULT_CONFIG,
    ...config,
    router: {...DEFAULT_CONFIG.router, ...(config.router ?? {})},
    limits: {...DEFAULT_LIMITS, ...(config.limits ?? {})},
    trainerNames: {...(config.trainerNames ?? {})},
    allowedTrainerIds: [...(config.allowedTrainerIds ?? [])],
  }
}

function nowIso(now) { return new Date(now).toISOString() }

function actionRow(components) { return {type: 1, components} }
function button(customId, label, style = 1) { return {type: 2, style, label, custom_id: customId} }

export class DiscordMeshService {
  constructor({
    config = {},
    roster,
    kernel,
    discord,
    statePath,
    linkCodesPath,
    now = Date.now,
    logger = () => {},
    router = undefined,
    publicBaseUrl = undefined,
  }) {
    if (!roster) throw new Error('Не передан roster')
    if (!kernel) throw new Error('Не передан kernel Kazusa')
    if (!discord) throw new Error('Не передан Discord-клиент')
    this.config = mergeConfig({...config, ...(publicBaseUrl !== undefined ? {publicBaseUrl} : {})})
    this.roster = roster
    this.kernel = kernel
    this.discord = discord
    this.now = now
    this.logger = logger
    const fallbackState = statePath ?? path.resolve(roster.root, '.local', 'discord-mesh', 'state.json')
    this.store = new JsonStateStore(fallbackState)
    this.linkCodes = new LinkCodeStore(linkCodesPath ?? path.resolve(roster.root, '.local', 'discord-mesh', 'link-codes.json'))
    this.state = this.store.load()
    this.router = router ?? new MessageRouter({
      roster,
      maxResponders: this.config.router.maxResponders,
      decisionCandidates: this.config.router.decisionCandidates,
      threshold: this.config.router.threshold,
      decide: this.config.decide,
      now: config.now ?? now,
      logger,
    })
    this.loopGuard = new LoopGuard({
      maxConsecutiveBots: this.config.maxConsecutiveBotMessages,
      maxInWindow: this.config.maxBotMessagesPerWindow,
      now,
    })
    this.recent = new Map()
    this.chatLocks = new Map()
    this.seenMessages = new Set()
    this.incomingTimes = new Map()
    this.unlinkedNoticeAt = new Map()
    this.closedNoticeAt = new Map()
    this.inFlight = new Map()
    this.routingInFlight = new Map()
    this.stats = {playerMessages: 0, characterMessages: 0, fallbackPosts: 0, blockedSecrets: 0, invitesAccepted: 0, groupsCreated: 0}
  }

  // --- Инициализация ---------------------------------------------------------

  async init() {
    const s = this.state
    await this.migrateState()
    s.playerRoles ??= {}
    s.optedOut ??= {}
    if (typeof this.kernel.ensureGeneral !== 'function') throw new Error('Ядро Kazusa не умеет создавать общий чат')
    const ids = this.roster.generalMemberIds(Object.keys(s.links.trainerToDiscord ?? {}))
    const previous = s.general.chatId
    const chatId = await this.kernel.ensureGeneral(ids, previous ?? null)
    if (!chatId) throw new Error('Не удалось создать общий чат Kazusa')
    if (!previous || chatId !== previous) {
      s.general = {...s.general, chatId, title: 'общий'}
      if (!s.createdAt) s.createdAt = new Date(this.now()).toISOString()
      await this.store.save()
    }
    if (this.config.channelId && !s.channelId) {
      s.channelId = this.config.channelId
      await this.store.save()
    }
    if (this.config.guildId && !s.guildId) {
      s.guildId = this.config.guildId
      await this.store.save()
    }
    return this
  }

  /**
   * Миграция старого состояния: все группы без явного access: "open"
   * становятся invitation-only. Адресные приглашения игроков привязываются
   * к текущему Discord-аккаунту тренера; чужие/осиротевшие отзываются.
   */
  async migrateState() {
    const s = this.state
    const now = this.now()
    let changed = false
    for (const conv of Object.values(s.conversations)) {
      if (conv.kind !== 'group') conv.kind = 'group'
      if (conv.status !== 'archived' && conv.status !== 'open') { conv.status = 'open'; changed = true }
      if (conv.access !== 'open' && conv.access !== 'invite') { conv.access = 'invite'; changed = true }
    }
    for (const invite of Object.values(s.invites)) {
      if (invite.kind !== 'player') continue
      if (invite.status === 'pending') {
        const current = s.links.trainerToDiscord[invite.targetId] ?? null
        if (!invite.targetDiscordId) {
          if (current) { invite.targetDiscordId = current; changed = true }
          else { invite.status = 'revoked'; invite.revokedAt = now; changed = true }
        } else if (!current || current !== invite.targetDiscordId) {
          invite.status = 'revoked'
          invite.revokedAt = now
          changed = true
        }
      }
    }
    for (const conv of Object.values(s.conversations)) {
      if (conv.status === 'archived') {
        for (const invite of Object.values(s.invites)) {
          if (invite.chatId === conv.chatId && invite.status === 'pending') {
            invite.status = 'revoked'; invite.revokedAt = now; changed = true
          }
        }
      }
    }
    if (!s.routing || typeof s.routing !== 'object') { s.routing = {}; changed = true }
    if (!s.attention || typeof s.attention !== 'object') { s.attention = {}; changed = true }
    if (changed) await this.store.save()
  }

  get ready() { return Boolean(this.state.general.chatId) }

  // --- Идентичность и участники ---------------------------------------------

  character(actorId) {
    const c = this.roster.character(actorId)
    if (!c) throw new Error(`Инструменты мессенджера доступны только героиням Shiokaze, а не «${actorId}»`)
    return c
  }

  nameOf(id) {
    const c = this.roster.character(id)
    if (c) return c.name
    return this.state.links.names?.[id] ?? this.config.trainerNames?.[id] ?? id
  }

  isCharacter(id) { return Boolean(this.roster.character(id)) }
  isLinkedTrainer(id) { return Boolean(this.state.links.trainerToDiscord?.[id]) }

  generalConversation() {
    return {
      chatId: this.state.general.chatId,
      kind: 'general',
      title: 'общий',
      ownerId: null,
      threadId: this.state.channelId,
      status: 'open',
      general: true,
    }
  }

  conversationByChatId(chatId) {
    if (!chatId) return undefined
    if (chatId === this.state.general.chatId) return this.generalConversation()
    return this.state.conversations[chatId]
  }

  conversationByThreadId(threadId) {
    if (!threadId) return undefined
    if (threadId === this.state.channelId) return this.generalConversation()
    for (const conv of Object.values(this.state.conversations)) {
      if (conv.threadId === threadId) return conv
    }
    return undefined
  }

  convAccess(conv) {
    if (conv.general || conv.kind === 'general') return 'open'
    return conv.access === 'open' ? 'open' : 'invite'
  }

  /** Видимость беседы для конкретного актора (героини или тренера). */
  async canSeeConversation(actorId, conv, {discordUserId = null, allowInvite = false} = {}) {
    if (conv.general || conv.kind === 'general') return true
    if ((await this.membersOf(conv)).includes(actorId)) return true
    if (!this.isCharacter(actorId) && discordUserId && this.trainerForDiscord(discordUserId) === actorId) {
      if (this.convAccess(conv) === 'open') return true
      if (allowInvite && await this.validPlayerInvite(actorId, discordUserId, conv.chatId)) return true
    }
    return false
  }

  /**
   * Ищет беседу только среди доступных актору. Для посторонних закрытые
   * беседы неотличимы от несуществующих: имя, id и ошибка не раскрывают их.
   */
  async resolveConversation(actorId, query, {allowActive = true, discordUserId = null, allowInvite = false} = {}) {
    if (query === undefined || query === null || query === '') {
      if (!allowActive) throw new Error('Не указана беседа')
      const activeId = this.state.activeChats[actorId]
      const active = this.conversationByChatId(activeId)
      if (active && await this.canSeeConversation(actorId, active, {discordUserId, allowInvite: false})) return active
      return this.generalConversation()
    }
    if (typeof query !== 'string') throw new Error('Неверный идентификатор беседы')
    const q = query.trim().replace(/^#/, '').toLowerCase()
    if (!q || ['общий', 'общая', 'general', 'lobby', 'main'].includes(q)) return this.generalConversation()
    if (query === this.state.general.chatId) return this.generalConversation()
    const byId = this.state.conversations[query] ?? this.state.conversations[`group:${query}`]
    const matches = byId ? [byId] : Object.values(this.state.conversations).filter((c) => c.title.toLowerCase() === q || c.threadId === query)
    const visible = []
    for (const conv of matches) {
      if (await this.canSeeConversation(actorId, conv, {discordUserId, allowInvite})) visible.push(conv)
    }
    if (visible.length === 1) return visible[0]
    if (visible.length > 1) throw new Error('Несколько бесед с таким названием; используйте chat_id')
    throw new Error('Беседа не найдена или недоступна')
  }

  /** Сериализует изменения состава одной беседы (accept/join/leave). */
  withChatLock(chatId, work) {
    const previous = this.chatLocks.get(chatId) ?? Promise.resolve()
    const run = previous.then(work, work)
    const tail = run.then(() => {}, () => {})
    this.chatLocks.set(chatId, tail)
    tail.finally(() => {
      if (this.chatLocks.get(chatId) === tail) this.chatLocks.delete(chatId)
    })
    return run
  }

  async membersOf(conv) {
    if (conv.general || conv.kind === 'general') {
      return this.roster.generalMemberIds(Object.keys(this.state.links.trainerToDiscord ?? {}))
    }
    return [...(await this.kernel.members(conv.chatId))]
  }

  async isMember(conv, id) {
    return (await this.membersOf(conv)).includes(id)
  }

  async requireMember(conv, id) {
    if (!(await this.isMember(conv, id))) {
      throw new Error('Беседа не найдена или недоступна')
    }
  }

  async describeConversation(conv) {
    const members = await this.membersOf(conv)
    return {
      chat_id: conv.chatId,
      title: conv.title,
      kind: conv.kind === 'general' ? 'general' : 'group',
      access: this.convAccess(conv),
      owner_id: conv.ownerId ?? null,
      status: conv.status ?? 'open',
      thread_id: conv.threadId ?? this.state.channelId,
      member_count: members.length,
      members: members.map((id) => ({id, name: this.nameOf(id), kind: this.isCharacter(id) ? 'character' : 'trainer'})),
    }
  }

  recentLines(chatId) { return this.recent.get(chatId) ?? [] }

  recordRecent(chatId, line) {
    const list = this.recent.get(chatId) ?? []
    list.push(line)
    this.recent.set(chatId, list.slice(-16))
  }

  // --- Привязка тренеров -----------------------------------------------------

  characterRole(userId) {
    const profile = this.config.characterRoles?.[userId]
    if (!profile || typeof profile.name !== 'string' || typeof profile.role !== 'string') return
    const name = cleanText(profile.name, 40)
    const role = cleanText(profile.role, 32)
    if (!name || !role || /[\r\n@<>·]/.test(name + role) || this.roster.resolve(name)) return
    if (Object.values(this.config.trainerNames).some(n => String(n).toLowerCase() === name.toLowerCase())) return
    const label = name + ' · ' + role
    assertNoSecret(label, 'Роль')
    return label
  }

  // The account gets a persistent, opaque Mesh identity, never an existing agent.
  async participant(userId, name, role) {
    if (!isSnowflake(userId) || (role && !roles.has(role))) return
    return this.withChatLock('mesh:players', async () => {
      const s = this.state
      let id = this.trainerForDiscord(userId)
      if (!id && (!this.config.autoTrainer || (s.optedOut[userId] && !role))) return
      const next = role ?? s.playerRoles[id] ?? 'trainer'
      const label = next === 'character' ? this.characterRole(userId) : playerName(name, next)
      if (!label) return
      if (!id) {
        do { id = 'trainer_mesh_' + randomBytes(9).toString('hex') }
        while (s.links.names[id] || this.config.allowedTrainerIds.includes(id))
        s.links.discordToTrainer[userId] = id
        s.links.trainerToDiscord[id] = userId
        try {
          await this.kernel.addMember(s.general.chatId, id)
        } catch (error) {
          delete s.links.discordToTrainer[userId]
          delete s.links.trainerToDiscord[id]
          throw error
        }
      }
      delete s.optedOut[userId]
      s.playerRoles[id] = next
      s.links.names[id] = label
      await this.store.save()
      return id
    })
  }

  allowedTrainer(trainerId) {
    if (String(trainerId).startsWith('trainer_mesh_')) return false
    if (!TRAINER_ID.test(String(trainerId ?? ''))) return false
    const allowed = this.config.allowedTrainerIds
    return !allowed.length || allowed.includes(trainerId)
  }

  linkTrainer(discordUserId, discordName, trainerId) {
    return this.withChatLock('mesh:players', () => this.bindIdentity(discordUserId, discordName, trainerId))
  }

  async bindIdentity(discordUserId, discordName, trainerId) {
    if (!isSnowflake(discordUserId)) throw new Error('Некорректный Discord ID')
    if (!this.allowedTrainer(trainerId)) throw new Error(`Тренер ${trainerId} не разрешён в этом мире`)
    const links = this.state.links
    // Один Discord-аккаунт — один тренер; один тренер — один аккаунт.
    // Смена аккаунта отзывает доступ старого аккаунта ко всем закрытым
    // беседам и аннулирует выданные ему приглашения; новый аккаунт должен
    // получить приглашения заново. Общий чат остаётся общим.
    const oldTrainer = links.discordToTrainer[discordUserId]
    if (oldTrainer && oldTrainer !== trainerId) {
      await this.removeTrainerAccess(oldTrainer, discordUserId)
      delete links.trainerToDiscord[oldTrainer]
    }
    const oldDiscord = links.trainerToDiscord[trainerId]
    if (oldDiscord && oldDiscord !== discordUserId) {
      await this.removeTrainerAccess(trainerId, oldDiscord)
      delete links.discordToTrainer[oldDiscord]
    }
    if (oldTrainer !== trainerId) delete links.discordToTrainer[discordUserId]
    delete this.state.optedOut[discordUserId]
    this.state.playerRoles[trainerId] = 'trainer'
    links.discordToTrainer[discordUserId] = trainerId
    links.trainerToDiscord[trainerId] = discordUserId
    links.names = {...(links.names ?? {}), [trainerId]: discordName || this.nameOf(trainerId)}
    // Тренер сразу становится участником общего чата Kazusa.
    if (this.state.general.chatId) {
      await this.kernel.addMember(this.state.general.chatId, trainerId).catch((error) => this.logger(`Не удалось добавить тренера в общий чат: ${String(error)}`))
    }
    await this.store.save()
    return {trainerId, discordUserId, name: links.names[trainerId]}
  }

  async unlinkTrainer(trainerId) {
    const discordUserId = this.state.links.trainerToDiscord[trainerId]
    if (!discordUserId) return false
    const result = await this.revokeLink(discordUserId)
    return Boolean(result.ok)
  }

  async redeemLinkCode(code, user) {
    const redeemed = await this.linkCodes.redeem(code, {now: this.now()})
    if (!redeemed.ok) {
      const reasons = {
        invalid: 'Код должен состоять из 8 букв и цифр.',
        missing: 'Такого кода нет. Создайте новый командой link-code.',
        used: 'Этот код уже использован. Создайте новый.',
        expired: 'Код истёк (10 минут). Создайте новый.',
      }
      return {ok: false, message: reasons[redeemed.reason] ?? 'Код не подошёл.'}
    }
    try {
      const linked = await this.linkTrainer(user.id, user.name, redeemed.trainerId)
      return {ok: true, message: `Готово: Discord привязан к тренеру ${linked.name}. Теперь можно писать в #общий; вход в закрытые беседы — по приглашению.`, ...linked}
    } catch (error) {
      return {ok: false, message: String(error.message ?? error)}
    }
  }

  trainerForDiscord(discordUserId) {
    return this.state.links.discordToTrainer?.[discordUserId]
  }

  discordForTrainer(trainerId) {
    return this.state.links.trainerToDiscord?.[trainerId]
  }

  // --- Доступ к беседам и адресные приглашения -------------------------------

  async expireInvites() {
    const now = this.now()
    let changed = false
    for (const invite of Object.values(this.state.invites)) {
      if (invite.status === 'pending' && invite.expiresAt <= now) {
        invite.status = 'expired'
        invite.respondedAt = now
        changed = true
      }
    }
    if (changed) await this.store.save()
  }

  revokePendingInvites(predicate, now = this.now()) {
    let changed = false
    for (const invite of Object.values(this.state.invites)) {
      if (invite.status === 'pending' && predicate(invite)) {
        invite.status = 'revoked'
        invite.revokedAt = now
        changed = true
      }
    }
    return changed
  }

  /** Действующее адресное приглашение игрока именно этому тренеру и аккаунту. */
  async validPlayerInvite(trainerId, discordUserId, chatId, inviteId = null) {
    await this.expireInvites()
    if (!trainerId || !discordUserId || this.trainerForDiscord(discordUserId) !== trainerId) return undefined
    const now = this.now()
    const conv = chatId ? this.conversationByChatId(chatId) : undefined
    if (chatId && (!conv || (conv.kind === 'group' && conv.status !== 'open'))) return undefined
    return Object.values(this.state.invites).find((invite) =>
      invite.kind === 'player' &&
      invite.status === 'pending' &&
      invite.targetId === trainerId &&
      invite.targetDiscordId === discordUserId &&
      invite.expiresAt > now &&
      (!chatId || invite.chatId === chatId) &&
      (!inviteId || invite.id === inviteId) &&
      this.state.conversations[invite.chatId]?.status === 'open')
  }

  async validPlayerInvitesFor(trainerId, discordUserId) {
    await this.expireInvites()
    if (!trainerId || !discordUserId || this.trainerForDiscord(discordUserId) !== trainerId) return []
    const now = this.now()
    return Object.values(this.state.invites)
      .filter((invite) =>
        invite.kind === 'player' && invite.status === 'pending' &&
        invite.targetId === trainerId && invite.targetDiscordId === discordUserId &&
        invite.expiresAt > now && this.state.conversations[invite.chatId]?.status === 'open')
      .sort((a, b) => b.createdAt - a.createdAt)
  }

  async addTrainerToThread(conv, discordUserId) {
    if (!discordUserId) return
    if (!conv.threadId || conv.threadDeleted || conv.threadArchived) await this.ensureThread(conv)
    try {
      await this.discord.addThreadMember(conv.threadId, discordUserId)
    } catch (error) {
      const status = Number(error?.status ?? 0)
      if (![400, 403, 404].includes(status)) throw error
      await this.discord.modifyChannel(conv.threadId, {archived: false})
      conv.threadArchived = false
      await this.discord.addThreadMember(conv.threadId, discordUserId)
    }
  }

  /**
   * Выдача доступа тренеру в уже открытую беседу. Вызывается под withChatLock.
   * При любой ошибке полностью откатывает ядро Kazusa, ветку Discord,
   * приглашение и activeChats.
   */
  async grantTrainerAccess(conv, trainerId, discordUserId, {invite = null} = {}) {
    if (conv.kind === 'group' && conv.status !== 'open') throw new Error('Беседа недоступна')
    const members = await this.membersOf(conv)
    const wasMember = members.includes(trainerId)
    if (!wasMember && members.length >= Math.min(MAX_GROUP_MEMBERS, this.config.limits.maxGroupMembers)) {
      throw new Error('В беседе уже максимум участников')
    }
    const activeBefore = this.state.activeChats[trainerId]
    const inviteBefore = invite ? {...invite} : null
    let kernelAdded = false
    try {
      if (!wasMember) {
        await this.kernel.addMember(conv.chatId, trainerId)
        kernelAdded = true
      }
      await this.addTrainerToThread(conv, discordUserId)
      this.state.activeChats[trainerId] = conv.chatId
      if (invite) {
        invite.status = 'accepted'
        invite.respondedAt = this.now()
        invite.acceptedBy = discordUserId
      }
      try {
        await this.store.save()
      } catch (error) {
        if (inviteBefore) Object.assign(invite, inviteBefore)
        throw error
      }
      return {ok: true, chatId: conv.chatId, threadId: conv.threadId, joined: !wasMember, invite: invite ?? null}
    } catch (error) {
      if (inviteBefore) Object.assign(invite, inviteBefore)
      if (kernelAdded) await this.kernel.leave(conv.chatId, trainerId).catch(() => {})
      if (kernelAdded && discordUserId && conv.threadId) {
        await this.discord.removeThreadMember(conv.threadId, discordUserId).catch(() => {})
      }
      if (activeBefore === undefined) delete this.state.activeChats[trainerId]
      else this.state.activeChats[trainerId] = activeBefore
      throw error
    }
  }

  async acceptPlayerInvite(inviteId, discordUserId) {
    const trainerId = this.trainerForDiscord(discordUserId)
    if (!trainerId) return {ok: false, message: 'Сначала привяжите Discord к тренеру: /link <код>.'}
    const invite = this.state.invites[inviteId]
    if (!invite || invite.kind !== 'player') return {ok: false, message: 'Приглашение не найдено или недоступно.'}
    const conv = this.conversationByChatId(invite.chatId)
    if (!conv) return {ok: false, message: 'Приглашение не найдено или недоступно.'}
    return this.withChatLock(conv.chatId, async () => {
      await this.expireInvites()
      if (invite.targetId !== trainerId || invite.targetDiscordId !== discordUserId || this.trainerForDiscord(discordUserId) !== trainerId) {
        return {ok: false, message: 'Приглашение не найдено или недоступно.'}
      }
      if (invite.status === 'accepted') {
        // Идемпотентный повтор: тот же тренер уже в беседе — второй раз не добавляем.
        const stillMember = (await this.membersOf(conv)).includes(trainerId)
        if (stillMember) return {ok: true, already: true, chatId: conv.chatId, threadId: conv.threadId, message: `Вы уже в беседе «${conv.title}»: <#${conv.threadId}>.`}
        return {ok: false, message: 'Приглашение уже неактивно.'}
      }
      if (invite.status !== 'pending' || invite.expiresAt <= this.now()) {
        if (invite.status === 'pending') invite.status = 'expired'
        await this.store.save()
        return {ok: false, message: 'Приглашение уже неактивно.'}
      }
      if (conv.status !== 'open') return {ok: false, message: 'Приглашение уже неактивно.'}
      const result = await this.grantTrainerAccess(conv, trainerId, discordUserId, {invite})
      return {ok: true, ...result, message: `Вы вошли в беседу «${conv.title}»: <#${conv.threadId}>.`}
    })
  }

  async declinePlayerInvite(inviteId, discordUserId) {
    const trainerId = this.trainerForDiscord(discordUserId)
    const invite = this.state.invites[inviteId]
    if (!invite || invite.kind !== 'player' || !trainerId || invite.targetId !== trainerId || invite.targetDiscordId !== discordUserId) {
      return {ok: false, message: 'Приглашение не найдено или недоступно.'}
    }
    const conv = this.conversationByChatId(invite.chatId)
    if (!conv) return {ok: false, message: 'Приглашение не найдено или недоступно.'}
    return this.withChatLock(conv.chatId, async () => {
      if (invite.status !== 'pending') return {ok: false, message: 'Приглашение уже неактивно.'}
      invite.status = 'declined'
      invite.respondedAt = this.now()
      await this.store.save()
      return {ok: true, message: `Вы отклонили приглашение в «${conv.title}».`}
    })
  }

  /**
   * Явный вход тренера в беседу по /join, кнопке или явно открытой группе.
   * Для invitation-only нужны действующее адресное приглашение и согласие
   * (этот вызов); для access: "open" приглашение не нужно. Все проверки
   * повторяются под блокировкой беседы до операций с ядром и веткой.
   */
  async joinConversation(trainerId, discordUserId, convOrQuery, {via = 'command', inviteId = null} = {}) {
    if (!trainerId || this.trainerForDiscord(discordUserId) !== trainerId) {
      throw new Error('Сначала привяжите Discord к тренеру: /link <код>.')
    }
    const conv = typeof convOrQuery === 'string'
      ? await this.resolveConversation(trainerId, convOrQuery, {allowActive: false, discordUserId, allowInvite: via !== 'message'})
      : convOrQuery
    if (!conv || (conv.kind === 'group' && conv.status !== 'open')) throw new Error('Беседа не найдена или недоступна')
    if (conv.general || conv.kind === 'general') return {ok: true, general: true, chatId: conv.chatId}
    return this.withChatLock(conv.chatId, async () => {
      const fresh = this.conversationByChatId(conv.chatId)
      if (!fresh || fresh.status !== 'open') throw new Error('Беседа не найдена или недоступна')
      const members = await this.membersOf(fresh)
      if (members.includes(trainerId)) {
        // Уже участник: восстанавливаем доступ к ветке, если он был потерян.
        await this.addTrainerToThread(fresh, discordUserId)
        this.state.activeChats[trainerId] = fresh.chatId
        await this.store.save()
        return {ok: true, already: true, chatId: fresh.chatId, threadId: fresh.threadId}
      }
      const open = this.convAccess(fresh) === 'open'
      let invite = null
      if (via === 'message') {
        // Сообщение в ветке само по себе не является согласием на приглашение:
        // автоматически входить можно только в явно открытую группу.
        if (!open) throw new Error('Эта беседа закрыта. Нужно принять приглашение.')
      } else {
        invite = await this.validPlayerInvite(trainerId, discordUserId, fresh.chatId, inviteId)
        if (!open && !invite) throw new Error('Беседа не найдена или недоступна')
        if (via === 'invite' && !invite) throw new Error('Приглашение не найдено или недоступно.')
      }
      const result = await this.grantTrainerAccess(fresh, trainerId, discordUserId, {invite})
      return {...result, already: false}
    })
  }

  /**
   * Убирает тренера из всех групповых бесед и веток, отзывает его приглашения.
   * Используется при /unlink и смене Discord-аккаунта.
   */
  async removeTrainerAccess(trainerId, discordUserId, {leaveGeneral = true} = {}) {
    for (const conv of this.activeGroups()) {
      await this.withChatLock(conv.chatId, async () => {
        const members = await this.kernel.members(conv.chatId).catch(() => [])
        if (members.includes(trainerId)) {
          await this.kernel.leave(conv.chatId, trainerId).catch((error) => this.logger(`Отзыв доступа: не удалось выйти из ${conv.chatId}: ${String(error)}`))
        }
        if (conv.threadId && discordUserId) {
          await this.discord.removeThreadMember(conv.threadId, discordUserId).catch((error) => this.logger(`Отзыв доступа: не удалось убрать из ветки ${conv.threadId}: ${String(error)}`))
        }
        const remaining = await this.kernel.members(conv.chatId).catch(() => [])
        if (conv.ownerId === trainerId) conv.ownerId = remaining[0] ?? null
        if (!remaining.length) {
          conv.status = 'archived'
          conv.archivedAt = this.now()
          await this.archiveThread(conv)
          this.revokePendingInvites((invite) => invite.chatId === conv.chatId)
        }
        if (this.state.activeChats[trainerId] === conv.chatId) delete this.state.activeChats[trainerId]
      })
    }
    if (leaveGeneral && this.state.general.chatId) {
      await this.kernel.leave(this.state.general.chatId, trainerId).catch(() => {})
    }
    this.revokePendingInvites((invite) => invite.kind === 'player' && (invite.targetId === trainerId || invite.targetDiscordId === discordUserId))
    delete this.state.activeChats[trainerId]
  }

  async resolveTrainerForInvite(query) {
    if (typeof query !== 'string') return undefined
    const q = query.trim()
    const links = this.state.links
    if (Object.hasOwn(links.trainerToDiscord,q)) return {id:q,name:this.nameOf(q)}
    const account = isSnowflake(q) && this.trainerForDiscord(q)
    if (account) return {id:account,name:this.nameOf(account)}
    const lower = q.toLowerCase()
    const matches = Object.keys(links.trainerToDiscord).filter(id => {
      const label = this.nameOf(id).toLowerCase()
      return label === lower || label.split(' · ')[0] === lower
    })
    if (matches.length > 1) throw Error('Несколько участников с таким именем. Укажите точный ID.')
    if (matches.length === 1) return {id:matches[0],name:this.nameOf(matches[0])}
    return undefined
  }

  // --- Лимиты ----------------------------------------------------------------

  pruneCounters(now) {
    const min = now - 24 * 60 * 60 * 1000
    for (const [key, list] of Object.entries(this.state.counters)) {
      const fresh = (Array.isArray(list) ? list : []).filter((t) => t > min)
      if (fresh.length) this.state.counters[key] = fresh
      else delete this.state.counters[key]
    }
  }

  checkQuota(key, limit, windowMs) {
    const now = this.now()
    this.pruneCounters(now)
    const count = (this.state.counters[key] ?? []).filter((t) => now - t < windowMs).length
    if (count >= limit) throw new Error(`Лимит исчерпан (${limit} за период). Попробуйте позже.`)
  }

  bumpCounter(key) {
    const now = this.now()
    this.pruneCounters(now)
    const list = this.state.counters[key] ?? []
    list.push(now)
    this.state.counters[key] = list.slice(-500)
  }

  activeGroups() {
    return Object.values(this.state.conversations).filter((c) => c.status === 'open')
  }

  // --- Настройка сервера -----------------------------------------------------

  async setupServer({guildId, categoryName = this.config.categoryName, channelName = this.config.channelName, categoryId, channelId, createMissing = true} = {}) {
    if (!isSnowflake(guildId)) throw new Error('Укажите guildId сервера (ID из Discord)')
    const bot = await this.discord.getCurrentUser()
    const app = await this.discord.getCurrentApplication()
    const guild = await this.discord.getGuild(guildId)
    const member = await this.discord.getGuildMember(guildId, bot.id)
    const roles = (await this.discord.getGuildRoles?.(guildId)) ?? guild.roles ?? []
    const channels = await this.discord.getGuildChannels(guildId)

    let category = categoryId ? channels.find((c) => c.id === categoryId) : channels.find((c) => c.type === 4 && c.name === categoryName)
    let channel = channelId ? channels.find((c) => c.id === channelId) : channels.find((c) => c.type === 0 && c.name === channelName && (!category || c.parent_id === category.id))
    const needCreate = !category || !channel
    if (needCreate) {
      const setupCheck = checkChannelPermissions({
        guild, member, channel: null, roles,
        names: requiredPermissions({forSetup: true}),
      })
      if (!setupCheck.ok) {
        throw new Error(`Боту не хватает прав для создания канала: ${setupCheck.missing.join(', ')}. Выдайте эти права (не Administrator) или создайте категорию и канал вручную и передайте --category-id/--channel-id.`)
      }
    }
    if (createMissing) {
      if (!category) {
        category = await this.discord.createGuildChannel(guildId, {name: categoryName, type: 4})
        channels.push(category)
      }
      if (!channel) {
        channel = await this.discord.createGuildChannel(guildId, {
          name: channelName, type: 0, parent_id: category.id,
          topic: 'Личный мессенджер академии Трэйсен. Беседы героинь живут в приватных ветках.',
        })
        channels.push(channel)
      }
    }
    if (!category || !channel) throw new Error('Не удалось найти или создать категорию и канал #общий')

    const check = checkChannelPermissions({
      guild, member, channel, roles, names: requiredPermissions({forSetup: false}),
    })
    if (!check.ok) {
      throw new Error(`Боту не хватает прав в #${channel.name}: ${check.missing.join(', ')}. Administrator не требуется и не должен выдаваться.`)
    }

    // Вебхук в родительском канале; в приватные ветки он публикует с thread_id.
    const hooks = await this.discord.getWebhooks(channel.id)
    let hook = hooks.find((h) => h.application_id === app.id && h.token) ?? hooks.find((h) => h.token && h.name === this.config.webhookName)
    if (!hook) hook = await this.discord.createWebhook(channel.id, {name: safeWebhookName(this.config.webhookName ?? 'Shiokaze')})
    if (!hook?.token) throw new Error('Discord не выдал токен вебхука для #общий')

    await this.registerApplicationCommands(app.id)
    this.state.roleCommand = true

    this.state.guildId = guildId
    this.state.categoryId = category.id
    this.state.channelId = channel.id
    this.state.webhookId = hook.id
    this.state.webhookToken = hook.token
    this.state.webhookName = hook.name ?? this.config.webhookName
    await this.store.save()
    this.config.categoryName = categoryName
    this.config.channelName = channelName
    this.config.guildId = guildId
    this.config.channelId = channel.id
    return {
      ok: true,
      bot: {id: bot.id, username: bot.username},
      guild: {id: guild.id, name: guild.name},
      category: {id: category.id, name: category.name},
      channel: {id: channel.id, name: channel.name},
      webhook: {id: hook.id, name: hook.name},
      permissions: {ok: true, administrator: check.isAdmin, bits: check.bits.toString()},
      commands: this.commands().map((c) => c.name),
    }
  }

  /**
   * Создаёт/обновляет только свои команды (/link, /chat, /newchat, /join,
   * /rename, /archive) и не трогает остальные команды приложения.
   */
  async registerApplicationCommands(appId) {
    const wanted = this.commands()
    if (typeof this.discord.listGlobalCommands === 'function' && typeof this.discord.createGlobalCommand === 'function' && typeof this.discord.editGlobalCommand === 'function') {
      let existing = []
      try { existing = await this.discord.listGlobalCommands(appId) } catch (error) {
        if (Number(error?.status ?? 0) !== 404) throw error
      }
      if (!Array.isArray(existing)) existing = []
      for (const command of wanted) {
        const found = existing.find((c) => c?.name === command.name)
        if (found?.id) await this.discord.editGlobalCommand(appId, found.id, command)
        else await this.discord.createGlobalCommand(appId, command)
      }
      return
    }
    await this.discord.registerGlobalCommands(appId, wanted)
  }

  commands() {
    return [
      {
        name: 'role', description: 'Ваша роль в разговорах Shiokaze. Без выбора вы тренер',
        options: [{type: 3, name: 'as', description: 'Выберите роль', required: true,
          choices: Array.from(roles, ([value,name]) => ({value,name}))}],
      },
      {
        name: 'link', description: 'Привязать Discord к тренеру по одноразовому коду',
        options: [{type: 3, name: 'code', description: 'Код из команды link-code', required: true, min_length: 8, max_length: 8}],
      },
      {
        name: 'chat', description: 'Беседы Shiokaze: открытые, свои и приглашения',
      },
      {
        name: 'join', description: 'Войти в открытую беседу или принять адресное приглашение',
        options: [
          {type: 3, name: 'chat', description: 'Название или chat_id беседы', required: true},
        ],
      },
      {
        name: 'unlink', description: 'Отвязать Discord от тренера и выйти из всех бесед',
      },
      {
        name: 'newchat', description: 'Создать свою групповую беседу с героинями',
        options: [
          {type: 3, name: 'title', description: 'Название беседы (до 80 знаков)', required: true, max_length: 80},
          {type: 3, name: 'members', description: 'Кого пригласить: имена или id через запятую', required: false, max_length: 400},
          {type: 5, name: 'open', description: 'Явно открытая группа: тренеры смогут входить без приглашения (по умолчанию закрытая)', required: false},
        ],
      },
      {
        name: 'rename', description: 'Переименовать свою беседу (создатель-тренер)',
        options: [
          {type: 3, name: 'chat', description: 'Название или chat_id беседы', required: true},
          {type: 3, name: 'title', description: 'Новое название (до 80 знаков)', required: true, max_length: 80},
        ],
      },
      {
        name: 'archive', description: 'Архивировать свою беседу (создатель-тренер)',
        options: [
          {type: 3, name: 'chat', description: 'Название или chat_id беседы', required: true},
        ],
      },
    ]
  }

  // --- Входящие из Discord ---------------------------------------------------

  async handleDispatch(name, data) {
    if (name === 'MESSAGE_CREATE') return this.handleMessageCreate(data)
    if (name === 'INTERACTION_CREATE') return this.handleInteraction(data)
    if (name === 'THREAD_UPDATE' || name === 'THREAD_DELETE') {
      const conv = this.conversationByThreadId(data?.id)
      if (conv && conv.kind === 'group') {
        if (name === 'THREAD_DELETE') {
          conv.threadDeleted = true
          conv.threadArchived = true
        } else {
          conv.threadArchived = Boolean(data.thread_metadata?.archived ?? false)
        }
        await this.store.save()
      }
      return {ok: true}
    }
    return {ok: false, ignored: true}
  }

  async handleMessageCreate(data) {
    if (!data || data.author?.bot || data.author?.system || data.webhook_id) return {ignored: 'bot'}
    const guildId = data.guild_id ?? data.guildId
    if (!guildId || (this.state.guildId && guildId !== this.state.guildId)) return {ignored: 'guild'}
    const conv = data.channel_id === this.state.channelId
      ? this.generalConversation()
      : this.conversationByThreadId(data.channel_id)
    if (!conv) return {ignored: 'channel'}
    if (conv.kind === 'group' && conv.status !== 'open') return {ignored: 'archived'}
    const messageId = String(data.id ?? '')
    if (!messageId || this.seenMessages.has(messageId)) return {ignored: 'duplicate'}
    this.seenMessages.add(messageId)
    if (this.seenMessages.size > 3000) {
      for (const old of this.seenMessages) {
        this.seenMessages.delete(old)
        if (this.seenMessages.size <= 2500) break
      }
    }
    const authorId = data.author?.id
    if (!isSnowflake(authorId)) return {ignored: 'author'}
    const text = readableDiscordMessage(data)
    if (!text) return {ignored: 'empty'}

    // Антиспам входящих: 1 сообщение в 1.2 с и не больше 12 в минуту от одного аккаунта.
    const now = this.now()
    const list = (this.incomingTimes.get(authorId) ?? []).filter((t) => now - t < 60_000)
    if (list.length >= 12 || (list.length && now - list.at(-1) < 1200)) {
      return {ignored: 'rate-limit'}
    }
    list.push(now)
    this.incomingTimes.set(authorId, list)

    if (text.length > 1000) {
      await this.safeDM(authorId, 'Сообщение длиннее 1000 знаков не передано героиням. Сократите его, пожалуйста.')
      return {ignored: 'too-long'}
    }
    try {
      assertNoSecret(text, 'Сообщение')
    } catch {
      this.stats.blockedSecrets += 1
      await this.safeDM(authorId, 'Сообщение похоже на токен, пароль или ключ, поэтому я не стал передавать его героиням. Удалите секрет и отправьте текст заново.')
      return {blocked: 'secret'}
    }

    const display = data.member?.nick ?? data.author?.global_name ?? data.author?.username ?? 'Игрок'
    let trainerId = this.trainerForDiscord(authorId)
    if (!trainerId && (conv.general || this.convAccess(conv) === 'open')) {
      trainerId = await this.participant(authorId, display)
    }
    if (!trainerId) {
      await this.notifyUnlinked(authorId, data.channel_id)
      return {ignored: 'unlinked'}
    }
    // Автовход сообщением разрешён только в явно открытую группу (access: "open").
    // В invitation-only тренер должен сначала принять адресное приглашение.
    if (!(await this.isMember(conv, trainerId))) {
      if (conv.general) return {denied: 'not-member'}
      try {
        await this.joinConversation(trainerId, authorId, conv, {via: 'message'})
      } catch (error) {
        const key = `${authorId}:${conv.chatId}`
        if ((this.closedNoticeAt.get(key) ?? 0) + 60_000 <= now) {
          this.closedNoticeAt.set(key, now)
          await this.safeDM(authorId, 'Эта беседа закрыта. Примите приглашение или попросите приглашение у участниц.')
        }
        return {denied: 'not-member'}
      }
    }
    if (this.trainerForDiscord(authorId) !== trainerId) return {ignored:'unlinked'}
    const role = this.state.playerRoles[trainerId]
    const trainerName = role === 'character'
      ? this.characterRole(authorId) ?? playerName(display, 'trainer')
      : playerName(display, role)
    this.state.links.names = {...(this.state.links.names ?? {}), [trainerId]: trainerName}
    this.recordRecent(conv.chatId, {senderId: trainerId, senderName: trainerName, text, at: now, isHuman: true})
    this.state.activity[trainerId] = {...(this.state.activity[trainerId] ?? {}), status: 'online', lastSeenAt: now, activeChatId: conv.chatId}
    this.state.activeChats[trainerId] = conv.chatId
    if (conv.kind === 'group') {
      conv.lastMessageAt = nowIso(now)
      conv.messageCount = (conv.messageCount ?? 0) + 1
    }
    await this.store.save()
    this.stats.playerMessages += 1
    try {
      await this.kernel.onPlayerMessage({
        chatId: conv.chatId, trainerId, trainerName, text, discordMessageId: messageId,
      })
    } catch (error) {
      this.logger(`Не удалось передать сообщение тренера в Kazusa: ${String(error)}`)
      return {error: 'kernel'}
    }
    return {ok: true, chatId: conv.chatId, trainerId}
  }

  async notifyUnlinked(discordUserId, channelId) {
    const now = this.now()
    if ((this.unlinkedNoticeAt.get(discordUserId) ?? 0) + 60_000 > now) return
    this.unlinkedNoticeAt.set(discordUserId, now)
    await this.safeDM(discordUserId, 'Для возвращения используйте /role в общем канале или привяжите Discord к тренеру: получите код у администратора и введите /link код.')
  }

  async safeDM(userId, content, components) {
    try {
      const dm = await this.discord.createDM(userId)
      return await this.discord.createMessage(dm.id, {
        content, ...(components ? {components} : {}), allowed_mentions: {parse: []},
      })
    } catch (error) {
      this.logger(`Не удалось отправить ЛС ${userId}: ${String(error)}`)
      return undefined
    }
  }

  /**
   * Полный отзыв привязки: убирает тренера из всех бесед и приватных веток,
   * отзывает приглашения, затем удаляет связь Discord ↔ тренер.
   */
  revokeLink(discordUserId) {
    return this.withChatLock('mesh:players', () => this.removeIdentity(discordUserId))
  }

  async removeIdentity(discordUserId) {
    const trainerId = this.trainerForDiscord(discordUserId)
    if (!trainerId) {
      if (!isSnowflake(discordUserId)) return {ok:false, message:'Нет профиля.'}
      this.state.optedOut[discordUserId] = true
      await this.store.save()
      return {ok:true, message:'Автовход отключён. Вернуться можно через /role или /link.'}
    }
    await this.removeTrainerAccess(trainerId, discordUserId)
    delete this.state.links.trainerToDiscord[trainerId]
    delete this.state.links.discordToTrainer[discordUserId]
    delete this.state.activeChats[trainerId]
    this.state.optedOut[discordUserId] = true
    delete this.state.playerRoles[trainerId]
    await this.store.save()
    return {ok: true, trainerId, message: `Discord отвязан от тренера ${this.nameOf(trainerId)}. Доступ к приватным веткам отозван.`}
  }

  // --- Приватные ветки -------------------------------------------------------

  async ensureThread(conv) {
    if (conv.general || conv.kind === 'general') return this.state.channelId
    if (!this.state.channelId) throw new Error('Сначала выполните setup: канал #общий ещё не настроен')
    if (!conv.threadId || conv.threadDeleted) {
      const thread = await this.discord.startPrivateThread(this.state.channelId, {
        name: conv.title,
        autoArchiveDuration: Number(this.config.autoArchiveMinutes) || 1440,
        invitable: false,
      })
      if (!thread?.id) throw new Error('Discord не создал приватную ветку')
      conv.threadId = thread.id
      conv.threadDeleted = false
      conv.threadArchived = false
      await this.store.save()
      return thread.id
    }
    if (conv.threadArchived) {
      try {
        await this.discord.modifyChannel(conv.threadId, {archived: false})
        conv.threadArchived = false
        await this.store.save()
      } catch (error) {
        this.logger(`Не удалось распаковать ветку ${conv.threadId}: ${String(error)}`)
      }
    }
    return conv.threadId
  }

  async archiveThread(conv) {
    if (!conv.threadId) return
    try {
      await this.discord.modifyChannel(conv.threadId, {archived: true})
      conv.threadArchived = true
    } catch (error) {
      this.logger(`Не удалось архивировать ветку ${conv.threadId}: ${String(error)}`)
    }
  }

  // --- Исходящие в Discord ---------------------------------------------------

  async onKernelMessage(delivery) {
    if (!delivery) return
    if (delivery.byPlayer) return
    const chatId = delivery.chatId ?? delivery.chat_id
    const conv = this.conversationByChatId(chatId)
    if (!conv) return
    if (conv.kind === 'group' && conv.status !== 'open') return
    const senderId = delivery.sender ?? delivery.sender_id
    const character = this.roster.character(senderId)
    if (!character) return
    if (!(await this.isMember(conv, senderId))) return
    const params = delivery.params ?? {}
    if (params.type === 'picture' || delivery.type === 'picture') return
    const isSticker = params.type === 'sticker' || delivery.type === 'sticker'
    const stickerName = params.sticker?.name ?? delivery.sticker
    if (isSticker && !this.roster.sticker(senderId, stickerName)) {
      this.logger(`Стикер ${stickerName} не найден в личной папке ${senderId}; публикация отменена`)
      return
    }
    const text = isSticker ? '' : cleanText(params.text ?? delivery.text ?? '', 2000)
    if (!text && !isSticker) return
    const now = this.now()
    this.recordRecent(conv.chatId, {senderId, senderName: character.name, text: isSticker ? `[стикер: ${stickerName}]` : text, at: now, isHuman: false})
    const activity = this.state.activity[senderId] ?? {}
    this.state.activity[senderId] = {...activity, status: activity.status ?? 'online', lastSpokeAt: now, lastSeenAt: now, lastChatId: conv.chatId}
    if (conv.kind === 'group') {
      conv.lastMessageAt = nowIso(now)
      conv.messageCount = (conv.messageCount ?? 0) + 1
    }
    await this.store.save()
    this.stats.characterMessages += 1
    return this.postCharacter(conv, character, {text, stickerName: isSticker ? stickerName : undefined})
  }

  async postCharacter(conv, character, {text = '', stickerName} = {}) {
    if (!this.state.webhookId || !this.state.webhookToken) {
      this.logger('Вебхук не настроен; выполните setup')
      return undefined
    }
    let threadId
    let channelId
    if (conv.general || conv.kind === 'general') {
      if (!this.state.channelId) return undefined
      channelId = this.state.channelId
      threadId = undefined
    } else {
      if (!this.state.channelId) return undefined
      channelId = await this.ensureThread(conv)
      threadId = channelId
    }
    let file
    if (stickerName) {
      const sticker = this.roster.sticker(character.id, stickerName)
      const filePath = this.roster.stickerFile(character.id, stickerName)
      if (!sticker || !filePath || !fs.existsSync(filePath)) return undefined
      const data = fs.readFileSync(filePath)
      if (data.length > MAX_STICKER_BYTES) throw new Error('Стикер больше 8 МБ')
      file = {name: sticker.name + sticker.ext, data, contentType: sticker.contentType}
    }
    const content = cleanText(text, 2000)
    assertNoSecret(content, 'Сообщение героини')
    const avatarUrl = this.roster.avatarUrl(character.id, this.config.publicBaseUrl)
    const payload = {
      threadId,
      wait: true,
      content: content || undefined,
      username: safeWebhookName(character.name),
      avatarUrl,
      allowedMentions: {parse: []},
      file,
    }
    const sendWebhook = async () => {
      const posted = await this.discord.executeWebhook(this.state.webhookId, this.state.webhookToken, payload)
      const postedId = posted?.id
      if (postedId && stickerName && character.reaction) {
        try { await this.discord.addReaction(channelId, postedId, character.reaction) } catch {}
      }
      return posted
    }
    try {
      return await sendWebhook()
    } catch (error) {
      const status = Number(error?.status ?? 0)
      // Ветка могла автоматически заархивироваться, пока о ней не было событий:
      // пробуем распаковать её и повторить вебхук один раз.
      if (threadId && [400, 403, 404].includes(status)) {
        try {
          await this.discord.modifyChannel(threadId, {archived: false})
          conv.threadArchived = false
          return await sendWebhook()
        } catch (retryError) {
          this.stats.fallbackPosts += 1
          this.logger(`Вебхук не сработал в приватной ветке (${status}); использую резервную публикацию ботом`)
          const fallbackText = content || `[стикер: ${stickerName}]`
          try {
            return await this.discord.createMessage(threadId, {
              content: `**${character.name}** · ${fallbackText}`.slice(0, 2000),
              allowed_mentions: {parse: []},
            })
          } catch (fallbackError) {
            this.logger(`Резервная публикация тоже не удалась: ${String(fallbackError)}`)
            return undefined
          }
        }
      }
      this.logger(`Не удалось опубликовать сообщение ${character.id}: ${String(error)}`)
      return undefined
    }
  }

  // --- Приглашения и беседы --------------------------------------------------

  async pendingInvitesFor(targetId) {
    await this.expireInvites()
    return Object.values(this.state.invites).filter((i) => i.targetId === targetId && i.status === 'pending')
  }

  async createInvite(actorId, conv, kind, targetId) {
    if (conv.general || conv.kind === 'general') throw new Error('В общий чат не нужно приглашать: он открыт для всей академии')
    if (conv.status !== 'open') throw new Error('Беседа не найдена или недоступна')
    await this.requireMember(conv, actorId)
    const members = await this.membersOf(conv)
    if (members.includes(targetId)) throw new Error(kind === 'character' ? 'Эта героиня уже в беседе' : 'Этот тренер уже в беседе')
    if (members.length >= Math.min(MAX_GROUP_MEMBERS, this.config.limits.maxGroupMembers)) throw new Error('В беседе уже максимум участников')
    const pending = await this.pendingInvitesFor(targetId)
    const existing = pending.find((i) => i.chatId === conv.chatId)
    if (existing) throw new Error('Приглашение уже отправлено и ждёт ответа')
    if (pending.length >= this.config.limits.pendingPerInvitee) throw new Error('У героини (или тренера) уже слишком много ожидающих приглашений')
    let targetDiscordId
    if (kind === 'player') {
      targetDiscordId = this.discordForTrainer(targetId)
      if (!targetDiscordId) throw new Error('Тренер не привязан к Discord; приглашение невозможно.')
    }
    this.checkQuota(`invite:${actorId}`, this.config.limits.invitesPerHour, 60 * 60 * 1000)
    const now = this.now()
    const invite = {
      id: newInviteId(), chatId: conv.chatId, kind, targetId, invitedBy: actorId,
      ...(targetDiscordId ? {targetDiscordId} : {}),
      status: 'pending', createdAt: now, expiresAt: now + INVITE_TTL_MS,
    }
    this.state.invites[invite.id] = invite
    this.bumpCounter(`invite:${actorId}`)
    await this.store.save()
    if (kind === 'character') {
      await this.kernel.notifyInvitation(targetId, {
        inviteId: invite.id, chatId: conv.chatId, title: conv.title, inviterId: actorId, inviterName: this.nameOf(actorId),
      })
    } else {
      await this.sendPlayerInvite(invite, conv)
    }
    return invite
  }

  async sendPlayerInvite(invite, conv) {
    const discordUserId = invite.targetDiscordId ?? this.discordForTrainer(invite.targetId)
    if (!discordUserId) return
    const inviterName = this.nameOf(invite.invitedBy)
    const content = `💌 ${inviterName} приглашает вас в закрытую беседу «${conv.title}». Нажмите «Принять», чтобы войти; без согласия доступ не откроется.`
    const components = [actionRow([
      button(`mesh:invite:accept:${invite.id}`, 'Принять', 3),
      button(`mesh:invite:decline:${invite.id}`, 'Отклонить', 2),
    ])]
    // Только личное сообщение адресату: название закрытой беседы не публикуется в общем канале.
    const dm = await this.safeDM(discordUserId, content, components)
    if (dm) {
      invite.message = {channelId: dm.channel_id ?? null, messageId: dm.id}
      await this.store.save()
    }
  }

  async findInvitationFor(actorId, args = {}) {
    const now = this.now()
    let invite
    if (args.invitation_id) {
      invite = this.state.invites[args.invitation_id]
    } else {
      const pending = await this.pendingInvitesFor(actorId)
      if (args.chat_id) {
        const conv = await this.resolveConversation(actorId, args.chat_id, {allowActive: false})
        invite = pending.filter((i) => i.chatId === conv.chatId).at(-1)
      } else {
        invite = pending.sort((a, b) => b.createdAt - a.createdAt)[0]
      }
    }
    if (!invite) throw new Error('У вас нет ожидающего приглашения')
    if (invite.status === 'pending' && invite.expiresAt < now) {
      invite.status = 'expired'
      await this.store.save()
    }
    if (invite.status !== 'pending') throw new Error(`Приглашение уже неактивно (${invite.status})`)
    if (invite.kind === 'character' && invite.targetId !== actorId) throw new Error('Это приглашение адресовано другой героине')
    return invite
  }

  async acceptInvitation(actorId, args = {}) {
    this.character(actorId)
    const invite = await this.findInvitationFor(actorId, args)
    if (invite.kind !== 'character') throw new Error('Это приглашение для игрока; персонаж не может принять его за тренера')
    const conv = this.conversationByChatId(invite.chatId)
    if (!conv) throw new Error('Беседа не найдена')
    return this.withChatLock(conv.chatId, async () => {
      // Приглашение могло быть отменено или беседа закрыта, пока ждали очередь.
      if (invite.kind !== 'character' || invite.targetId !== actorId) throw new Error('Приглашение не найдено или недоступно')
      if (invite.status === 'accepted') {
        const stillMember = (await this.membersOf(conv)).includes(actorId)
        if (stillMember) return {ok: true, accepted: true, already: true, chat_id: conv.chatId, title: conv.title, thread_id: conv.threadId}
        throw new Error('Приглашение уже неактивно')
      }
      if (invite.status !== 'pending') throw new Error('Приглашение уже неактивно')
      if (invite.expiresAt <= this.now()) {
        invite.status = 'expired'
        await this.store.save()
        throw new Error('Приглашение уже неактивно')
      }
      if (conv.status !== 'open') throw new Error('Приглашение уже неактивно')
      const members = await this.membersOf(conv)
      if (members.length >= Math.min(MAX_GROUP_MEMBERS, this.config.limits.maxGroupMembers)) throw new Error('В беседе уже максимум участников')
      let added = false
      try {
        if (!members.includes(actorId)) {
          await this.kernel.addMember(conv.chatId, actorId)
          added = true
        }
        invite.status = 'accepted'
        invite.respondedAt = this.now()
        this.state.activeChats[actorId] = conv.chatId
        this.state.activity[actorId] = {...(this.state.activity[actorId] ?? {}), activeChatId: conv.chatId, lastSeenAt: this.now()}
        this.stats.invitesAccepted += 1
        await this.store.save()
      } catch (error) {
        if (added) await this.kernel.leave(conv.chatId, actorId).catch(() => {})
        throw error
      }
      return {ok: true, accepted: true, chat_id: conv.chatId, title: conv.title, thread_id: conv.threadId}
    })
  }

  async declineInvitation(actorId, args = {}) {
    this.character(actorId)
    const invite = await this.findInvitationFor(actorId, args)
    if (invite.kind !== 'character') throw new Error('Это приглашение для игрока')
    invite.status = 'declined'
    invite.respondedAt = this.now()
    await this.store.save()
    return {ok: true, declined: true, chat_id: invite.chatId}
  }

  // --- Инструменты героинь ---------------------------------------------------

  async tool(actorId, name, args = {}) {
    if (!TOOL_NAMES.includes(name)) throw new Error(`Инструмент ${name} не разрешён`)
    this.character(actorId)
    const now = this.now()
    switch (name) {
      case 'create_group_chat': return this.toolCreateGroup(actorId, args)
      case 'invite_character': return this.toolInviteCharacter(actorId, args)
      case 'invite_player': return this.toolInvitePlayer(actorId, args)
      case 'accept_invitation': return this.acceptInvitation(actorId, args)
      case 'decline_invitation': return this.declineInvitation(actorId, args)
      case 'leave_group_chat': return this.toolLeave(actorId, args)
      case 'switch_chat': return this.toolSwitch(actorId, args)
      case 'discord_send_message': return this.toolSendMessage(actorId, args)
      case 'send_sticker': return this.toolSendSticker(actorId, args)
      case 'get_chat_members': return this.toolGetMembers(actorId, args)
      case 'get_unread_messages': return this.toolUnread(actorId, args)
      case 'rename_group_chat': return this.toolRename(actorId, args)
      case 'archive_group_chat': return this.toolArchive(actorId, args)
      default: throw new Error(`Неизвестный инструмент ${name}`)
    }
  }

  async toolCreateGroup(actorId, args) {
    const title = validateTitle(args.title)
    const now = this.now()
    this.checkQuota(`create:hour:${actorId}`, this.config.limits.createPerHour, 60 * 60 * 1000)
    this.checkQuota(`create:day:${actorId}`, this.config.limits.createPerDay, 24 * 60 * 60 * 1000)
    if (this.activeGroups().filter((c) => c.ownerId === actorId).length >= this.config.limits.ownedActive) {
      throw new Error('У вас уже слишком много открытых бесед; архивируйте старую.')
    }
    if (this.activeGroups().length >= this.config.limits.maxActiveGroups) throw new Error('Слишком много открытых бесед на сервере; попробуйте позже.')
    const initial = Array.isArray(args.members) ? args.members : []
    const targets = []
    for (const value of initial.slice(0, MAX_GROUP_MEMBERS - 1)) {
      const c = this.roster.resolve(value)
      if (!c) throw new Error(`Героиня «${value}» не найдена`)
      if (c.id !== actorId && !targets.includes(c.id)) targets.push(c.id)
    }
    const access = args.access === 'open' || args.open === true ? 'open' : 'invite'
    const chatId = await this.kernel.createChat(actorId, title)
    const conv = {
      chatId, kind: 'group', title, ownerId: actorId, threadId: null,
      status: 'open', access, createdAt: now, lastMessageAt: null, messageCount: 0,
      threadArchived: false, threadDeleted: false,
    }
    try {
      await this.ensureThread(conv)
    } catch (error) {
      await this.kernel.leave(chatId, actorId).catch(() => {})
      throw error
    }
    this.state.conversations[chatId] = conv
    this.state.activeChats[actorId] = chatId
    this.bumpCounter(`create:hour:${actorId}`)
    this.bumpCounter(`create:day:${actorId}`)
    this.stats.groupsCreated += 1
    await this.store.save()
    const invited = []
    for (const target of targets) {
      try {
        const invite = await this.createInvite(actorId, conv, 'character', target)
        invited.push({id: target, name: this.nameOf(target), invitation_id: invite.id})
      } catch (error) {
        // Лимит приглашений не должен отменять уже созданную беседу.
        this.logger(`Приглашение ${target} не создано: ${String(error)}`)
      }
    }
    return {
      ok: true, chat_id: chatId, title, access, thread_id: conv.threadId, owner_id: actorId,
      invited, note: access === 'open'
        ? 'Беседа явно открыта: тренеры могут войти в неё без приглашения; героини входят по приглашению.'
        : 'Беседа закрытая (invitation-only): участники входят только после accept_invitation; тренерам нужно адресное приглашение.',
    }
  }

  async toolInviteCharacter(actorId, args) {
    const conv = await this.resolveConversation(actorId, args.chat_id, {allowActive: true})
    const target = this.roster.resolve(args.character ?? args.character_id)
    if (!target) throw new Error(`Героиня «${args.character ?? args.character_id ?? ''}» не найдена`)
    const invite = await this.createInvite(actorId, conv, 'character', target.id)
    return {ok: true, invitation_id: invite.id, chat_id: conv.chatId, title: conv.title, invited: {id: target.id, name: target.name}, status: 'pending'}
  }

  async toolInvitePlayer(actorId, args) {
    const conv = await this.resolveConversation(actorId, args.chat_id, {allowActive: true})
    const target = await this.resolveTrainerForInvite(args.trainer ?? args.player ?? args.trainer_id)
    if (!target) throw new Error('Тренер не найден среди привязанных игроков. Игрок должен сначала выполнить /link.')
    const invite = await this.createInvite(actorId, conv, 'player', target.id)
    return {ok: true, invitation_id: invite.id, chat_id: conv.chatId, title: conv.title, invited: target, status: 'pending', note: this.convAccess(conv) === 'open' ? 'Кнопки приглашения отправлены игроку; в открытую беседу он может войти и сам.' : 'Кнопки приглашения отправлены игроку в ЛС; без его согласия доступ не откроется.'}
  }

  async toolLeave(actorId, args) {
    const conv = await this.resolveConversation(actorId, args.chat_id, {allowActive: true})
    if (conv.general || conv.kind === 'general') throw new Error('Из общего чата нельзя выйти; можно переключиться в него через switch_chat.')
    if (conv.status !== 'open') throw new Error('Беседа уже в архиве')
    return this.withChatLock(conv.chatId, async () => {
      await this.requireMember(conv, actorId)
      await this.kernel.leave(conv.chatId, actorId)
      const linkedDiscordId = this.discordForTrainer(actorId)
      if (linkedDiscordId) await this.discord.removeThreadMember?.(conv.threadId, linkedDiscordId).catch(() => {})
      const remaining = await this.kernel.members(conv.chatId)
      if (conv.ownerId === actorId) conv.ownerId = remaining[0] ?? null
      if (this.state.activeChats[actorId] === conv.chatId) this.state.activeChats[actorId] = this.state.general.chatId
      let archived = false
      if (!remaining.length) {
        conv.status = 'archived'
        conv.archivedAt = this.now()
        await this.archiveThread(conv)
        this.revokePendingInvites((invite) => invite.chatId === conv.chatId)
        archived = true
      }
      await this.store.save()
      return {ok: true, left: true, chat_id: conv.chatId, archived, active_chat_id: this.state.activeChats[actorId]}
    })
  }

  async toolSwitch(actorId, args) {
    const conv = await this.resolveConversation(actorId, args.chat_id ?? args.chat, {allowActive: false})
    if (conv.kind === 'group' && conv.status !== 'open') throw new Error('Беседа в архиве')
    await this.requireMember(conv, actorId)
    this.state.activeChats[actorId] = conv.chatId
    this.state.activity[actorId] = {...(this.state.activity[actorId] ?? {}), activeChatId: conv.chatId, lastSeenAt: this.now()}
    await this.store.save()
    return {ok: true, active_chat_id: conv.chatId, title: conv.title, access: this.convAccess(conv), kind: conv.kind === 'general' ? 'general' : 'group'}
  }

  async toolSendMessage(actorId, args) {
    const conv = await this.resolveConversation(actorId, args.chat_id, {allowActive: true})
    if (conv.kind === 'group' && conv.status !== 'open') throw new Error('Беседа в архиве; отправлять сообщения в неё нельзя')
    await this.requireMember(conv, actorId)
    const text = validateMessage(args.text ?? args.message)
    assertNoSecret(text, 'Сообщение')
    const now = this.now()
    const guard = this.loopGuard.allow(conv.chatId, {senderId: actorId, isBot: true, at: now})
    if (!guard.ok) throw new Error(guard.message)
    const running = this.inFlight.get(conv.chatId) ?? 0
    if (running >= Math.max(1, this.config.maxParallelReplies)) throw new Error('В беседе уже отвечает максимум героинь одновременно; подождите пару секунд.')
    this.inFlight.set(conv.chatId, running + 1)
    try {
      const result = await this.kernel.sendMessage(actorId, conv.chatId, text, {requestId: newId('discord')})
      this.state.activeChats[actorId] = conv.chatId
      await this.store.save()
      return {ok: true, chat_id: conv.chatId, message_id: result?.messageId ?? null}
    } finally {
      this.inFlight.set(conv.chatId, Math.max(0, (this.inFlight.get(conv.chatId) ?? 1) - 1))
    }
  }

  async toolSendSticker(actorId, args) {
    const conv = await this.resolveConversation(actorId, args.chat_id, {allowActive: true})
    if (conv.kind === 'group' && conv.status !== 'open') throw new Error('Беседа в архиве')
    await this.requireMember(conv, actorId)
    const name = String(args.sticker ?? args.name ?? '').trim().replace(/^\[sticker=/, '').replace(/\]$/, '')
    const sticker = this.roster.sticker(actorId, name)
    if (!sticker) throw new Error(`У вас нет стикера «${name}». Личные стикеры: ${Object.keys(this.roster.character(actorId).stickers).join(', ')}`)
    const now = this.now()
    const guard = this.loopGuard.allow(conv.chatId, {senderId: actorId, isBot: true, at: now})
    if (!guard.ok) throw new Error(guard.message)
    const result = await this.kernel.sendSticker(actorId, conv.chatId, name, {requestId: newId('discord')})
    this.state.activeChats[actorId] = conv.chatId
    await this.store.save()
    return {ok: true, chat_id: conv.chatId, sticker: name, message_id: result?.messageId ?? null}
  }

  async toolGetMembers(actorId, args) {
    const conv = await this.resolveConversation(actorId, args.chat_id, {allowActive: true})
    await this.requireMember(conv, actorId)
    return await this.describeConversation(conv)
  }

  async toolUnread(actorId, args) {
    const conv = await this.resolveConversation(actorId, args.chat_id, {allowActive: true})
    if (conv.kind === 'group' && conv.status !== 'open') throw new Error('Беседа в архиве')
    await this.requireMember(conv, actorId)
    const lines = await this.kernel.readUnread(actorId, conv.chatId)
    const messages = (lines ?? []).map((line) => ({
      sender_id: line.sender ?? line.senderId,
      sender_name: line.senderName ?? this.nameOf(line.sender ?? line.senderId),
      text: line.text ?? (line.sticker ? `[стикер: ${line.sticker}]` : ''),
      at: line.timestamp ?? line.at ?? null,
    }))
    if (messages.length) {
      this.state.activity[actorId] = {...(this.state.activity[actorId] ?? {}), lastSeenAt: this.now()}
    }
    return {ok: true, chat_id: conv.chatId, title: conv.title, unread: messages.length, messages}
  }

  async renameConversation(actorId, query, rawTitle) {
    const conv = await this.resolveConversation(actorId, query, {allowActive: query === undefined || query === ''})
    if (conv.general || conv.kind === 'general') throw new Error('Общий канал переименовать нельзя')
    if (conv.status !== 'open') throw new Error('Беседа в архиве')
    return this.withChatLock(conv.chatId, async () => {
      await this.requireMember(conv, actorId)
      const title = validateTitle(rawTitle)
      await this.kernel.rename(actorId, conv.chatId, title)
      conv.title = title
      if (conv.threadId) {
        try { await this.discord.modifyChannel(conv.threadId, {name: title}) } catch (error) { this.logger(`Не удалось переименовать ветку: ${String(error)}`) }
      }
      await this.store.save()
      return {ok: true, chat_id: conv.chatId, title}
    })
  }

  async archiveConversation(actorId, query) {
    const conv = await this.resolveConversation(actorId, query, {allowActive: query === undefined || query === ''})
    if (conv.general || conv.kind === 'general') throw new Error('Общий канал архивировать нельзя')
    if (conv.status !== 'open') throw new Error('Беседа уже в архиве')
    return this.withChatLock(conv.chatId, async () => {
      await this.requireMember(conv, actorId)
      if (conv.ownerId && conv.ownerId !== actorId) throw new Error('Архивировать беседу может только её создатель')
      conv.status = 'archived'
      conv.archivedAt = this.now()
      await this.archiveThread(conv)
      this.revokePendingInvites((invite) => invite.chatId === conv.chatId)
      for (const [memberId, active] of Object.entries(this.state.activeChats)) {
        if (active === conv.chatId) this.state.activeChats[memberId] = this.state.general.chatId
      }
      await this.store.save()
      return {ok: true, archived: true, chat_id: conv.chatId, title: conv.title}
    })
  }

  async toolRename(actorId, args) {
    return this.renameConversation(actorId, args.chat_id, args.title ?? args.name)
  }

  async toolArchive(actorId, args) {
    return this.archiveConversation(actorId, args.chat_id)
  }

  // --- Взаимодействия Discord ------------------------------------------------

  async handleInteraction(data) {
    if (!data) return {ok: false}
    if (data.type === 1) {
      await this.discord.respondInteraction(data.id, data.token, {type: 1})
      return {ok: true, pong: true}
    }
    if (data.type !== 2 && data.type !== 3) return {ok: false, ignored: true}
    const userId = data.member?.user?.id ?? data.user?.id
    const userName = data.member?.nick ?? data.member?.user?.global_name ?? data.member?.user?.username ?? data.user?.global_name ?? data.user?.username ?? 'игрок'
    // Discord даёт 3 секунды на первый ответ. Сразу подтверждаем получение
    // (deferred, type 5) и потом editing original response (type 4).
    const deferred = typeof this.discord.editInteractionResponse === 'function'
    if (deferred) {
      await this.discord.respondInteraction(data.id, data.token, {type: 5, data: {flags: 64}})
    }
    const reply = async (content, components) => {
      const body = {
        content: String(content).slice(0, 2000),
        flags: 64,
        allowed_mentions: {parse: []},
        ...(components ? {components} : {}),
      }
      if (deferred) {
        let appId = this._applicationId
        if (!appId) {
          const app = this.discord.getCurrentApplication
            ? await this.discord.getCurrentApplication().catch(() => undefined)
            : undefined
          appId = app?.id
          if (appId) this._applicationId = appId
        }
        if (appId) {
          await this.discord.editInteractionResponse(appId, data.token, body)
          return
        }
      }
      await this.discord.respondInteraction(data.id, data.token, {type: 4, data: body})
    }
    const options = Array.isArray(data.data?.options) ? data.data.options : []
    const option = (name) => String(options.find((o) => o.name === name)?.value ?? '')
    const boolOption = (name) => options.find((o) => o.name === name)?.value === true
    const localUser = data.guild_id === this.state.guildId && data.member?.user && !data.member.user.bot
    const requireTrainer = async () => {
      const trainerId = this.trainerForDiscord(userId) ?? (localUser ? await this.participant(userId, userName) : undefined)
      if (!trainerId) await reply('Сначала привяжите Discord к тренеру: /link <код>. Код выдаёт администратор командой link-code.')
      return trainerId
    }
    try {
      if (data.type === 2) {
        const commandName = data.data?.name
        if (data.guild_id && data.guild_id !== this.state.guildId) {
          await reply('Команда доступна только на сервере Shiokaze.')
          return {ok:false}
        }
        if (commandName === 'role') {
          const role = option('as')
          const id = localUser && roles.has(role) && await this.participant(userId, userName, role)
          await reply(id ? 'Следующие сообщения будут от имени «' + this.nameOf(id) + '». Доступ к беседам не меняется.'
            : role === 'character' ? 'Попросите владельца назначить вам персонажа в characterRoles.'
            : 'Выберите роль на сервере Shiokaze. При закрытой регистрации нужен /link.')
          return {ok:Boolean(id)}
        }
        if (commandName === 'link') {
          const result = await this.redeemLinkCode(option('code'), {id: userId, name: userName})
          await reply(result.message)
          return result
        }
        if (commandName === 'unlink') {
          const result = await this.revokeLink(userId)
          await reply(result.message)
          return result
        }
        if (commandName === 'chat') {
          const trainerId = await requireTrainer()
          if (!trainerId) return {ok: false}
          const rows = await this.chatPanelRows(trainerId, userId)
          await reply('Беседы Shiokaze: общий чат, открытые группы и беседы, куда вас пригласили или где вы уже состоите. Закрытые беседы посторонним не показываются.', rows)
          return {ok: true}
        }
        if (commandName === 'join') {
          const trainerId = await requireTrainer()
          if (!trainerId) return {ok: false}
          const entered = await this.joinConversation(trainerId, userId, option('chat'), {via: 'command'})
          if (entered.general) {
            await reply(`Общий чат открыт для всех: <#${this.state.channelId}>.`)
            return {ok: true, chatId: entered.chatId, general: true}
          }
          const conv = this.conversationByChatId(entered.chatId)
          await reply(`Вы вошли в беседу «${conv.title}»: <#${conv.threadId}>.`)
          return {ok: true, chatId: entered.chatId, threadId: entered.threadId}
        }
        if (commandName === 'newchat') {
          const trainerId = await requireTrainer()
          if (!trainerId) return {ok: false}
          const title = option('title')
          const memberList = option('members').split(',').map((s) => s.trim()).filter(Boolean)
          const created = await this.createTrainerChat(trainerId, userId, title, memberList, {open: boolOption('open')})
          await reply(`Беседа «${created.title}» создана (${created.access === 'open' ? 'открытая' : 'закрытая, по приглашениям'}): <#${created.threadId}>. ${created.invited.length ? 'Приглашения отправлены: ' + created.invited.map((i) => i.name).join(', ') + '.' : 'Можно позвать героинь через /chat, /join или попросить их в беседе.'}`)
          return {ok: true, ...created}
        }
        if (commandName === 'rename' || commandName === 'archive') {
          const trainerId = await requireTrainer()
          if (!trainerId) return {ok: false}
          const chatQuery = option('chat')
          const conv = await this.resolveConversation(trainerId, chatQuery, {allowActive: false, discordUserId: userId, allowInvite: false})
          if (commandName === 'rename') {
            const renamed = await this.renameConversation(trainerId, conv.chatId, option('title'))
            await reply(`Беседа переименована: «${renamed.title}».`)
            return {ok: true, ...renamed}
          }
          const archived = await this.archiveConversation(trainerId, conv.chatId)
          await reply(`Беседа «${archived.title}» в архиве. История осталась в ветке.`)
          return {ok: true, ...archived}
        }
        await reply('Неизвестная команда.')
        return {ok: false}
      }
      if (data.type === 3) {
        const customId = String(data.data?.custom_id ?? '')
        const result = await this.handleComponent(customId, userId, userName)
        await reply(result.message)
        return result
      }
    } catch (error) {
      this.logger(`Ошибка взаимодействия Discord: ${String(error)}`)
      try { await reply(`Не получилось: ${String(error.message ?? error)}`) } catch {}
      return {ok: false, error: String(error.message ?? error)}
    }
    return {ok: false}
  }

  /** Групповая беседа, созданная тренером-игроком (он владелец). */
  async createTrainerChat(trainerId, discordUserId, rawTitle, memberQueries = [], {open = false} = {}) {
    if (!this.isLinkedTrainer(trainerId)) throw new Error('Тренер не привязан к Discord')
    const title = validateTitle(rawTitle)
    const access = open === true ? 'open' : 'invite'
    const now = this.now()
    this.checkQuota(`create:hour:${trainerId}`, this.config.limits.createPerHour, 60 * 60 * 1000)
    this.checkQuota(`create:day:${trainerId}`, this.config.limits.createPerDay, 24 * 60 * 60 * 1000)
    if (this.activeGroups().filter((c) => c.ownerId === trainerId).length >= this.config.limits.ownedActive) throw new Error('У вас уже слишком много открытых бесед; архивируйте старую.')
    if (this.activeGroups().length >= this.config.limits.maxActiveGroups) throw new Error('Слишком много открытых бесед на сервере; попробуйте позже.')
    const targets = []
    for (const query of memberQueries.slice(0, MAX_GROUP_MEMBERS - 1)) {
      const c = this.roster.resolve(query)
      if (!c) throw new Error(`Героиня «${query}» не найдена`)
      if (!targets.includes(c.id)) targets.push(c.id)
    }
    const chatId = await this.kernel.createChat(trainerId, title)
    const conv = {
      chatId, kind: 'group', title, ownerId: trainerId, threadId: null,
      status: 'open', access, createdAt: now, lastMessageAt: null, messageCount: 0,
      threadArchived: false, threadDeleted: false,
    }
    try {
      await this.ensureThread(conv)
      await this.addTrainerToThread(conv, discordUserId)
    } catch (error) {
      await this.kernel.leave(chatId, trainerId).catch(() => {})
      const leftover = this.activeGroups().find((c) => c.chatId === chatId)
      if (leftover) { leftover.status = 'archived'; leftover.archivedAt = now }
      throw error
    }
    this.state.conversations[chatId] = conv
    this.state.activeChats[trainerId] = chatId
    this.bumpCounter(`create:hour:${trainerId}`)
    this.bumpCounter(`create:day:${trainerId}`)
    this.stats.groupsCreated += 1
    await this.store.save()
    const invited = []
    for (const target of targets) {
      try {
        const invite = await this.createInvite(trainerId, conv, 'character', target)
        invited.push({id: target, name: this.nameOf(target), invitation_id: invite.id})
      } catch (error) {
        this.logger(`Приглашение ${target} не создано: ${String(error)}`)
      }
    }
    return {chatId, title, access, threadId: conv.threadId, ownerId: trainerId, invited}
  }

  /**
   * Панель /chat показывает только доступные тренеру беседы: общий канал,
   * явно открытые группы, беседы с его участием и закрытые беседы, куда его
   * адресно пригласили. Посторонние закрытые беседы и их названия скрыты.
   */
  async chatPanelRows(trainerId, userId) {
    const general = this.generalConversation()
    const invites = await this.validPlayerInvitesFor(trainerId, userId)
    const invitedByChat = new Map()
    for (const invite of [...invites].reverse()) invitedByChat.set(invite.chatId, invite)
    const visible = []
    const groups = this.activeGroups().sort((a, b) => String(b.lastMessageAt ?? '').localeCompare(String(a.lastMessageAt ?? '')))
    for (const conv of groups) {
      const members = await this.membersOf(conv)
      const inside = members.includes(trainerId)
      if (inside) { visible.push({conv, inside: true}); continue }
      if (this.convAccess(conv) === 'open') { visible.push({conv, inside: false, open: true}); continue }
      const invite = invitedByChat.get(conv.chatId)
      if (invite) visible.push({conv, inside: false, invite})
    }
    const buttons = [button(`mesh:chat:leave:${general.chatId}`, 'Выйти: общий'.slice(0, 80), 2)]
    for (const item of visible.slice(0, 24)) {
      const {conv, inside, open, invite} = item
      if (inside) {
        buttons.push(button(`mesh:chat:leave:${conv.chatId}`, `Выйти: ${conv.title}`.slice(0, 80), 2))
      } else if (open) {
        buttons.push(button(`mesh:chat:join:${conv.chatId}`, `Войти: ${conv.title}`.slice(0, 80), 3))
      } else if (invite) {
        buttons.push(button(`mesh:invite:accept:${invite.id}`, `Принять: ${conv.title}`.slice(0, 80), 1))
      }
    }
    const rows = []
    for (let i = 0; i < buttons.length && rows.length < 5; i += 5) rows.push(actionRow(buttons.slice(i, i + 5)))
    return rows
  }

  async handleComponent(customId, userId, userName) {
    const [area, action, ...rest] = customId.split(':')
    if (area !== 'mesh') throw new Error('Неизвестная кнопка')
    const trainerId = this.trainerForDiscord(userId)
    if (!trainerId) return {ok: false, message: 'Сначала привяжите Discord к тренеру: /link <код>.'}
    const value = rest.join(':')
    if (action === 'invite') {
      const [decision, inviteId] = value.split(':')
      if (decision === 'accept') return this.acceptPlayerInvite(inviteId, userId)
      if (decision === 'decline') return this.declinePlayerInvite(inviteId, userId)
      return {ok: false, message: 'Неизвестное действие приглашения.'}
    }
    if (action === 'chat') {
      const [decision, ...chatParts] = value.split(':')
      const chatId = chatParts.join(':')
      const conv = this.conversationByChatId(chatId)
      if (!conv || (conv.kind === 'group' && conv.status !== 'open')) return {ok: false, message: 'Беседа не найдена или недоступна.'}
      if (decision === 'join') {
        if (conv.general) return {ok: true, message: 'Общий чат и так открыт: напишите сообщение в <#' + this.state.channelId + '>.'}
        try {
          const entered = await this.joinConversation(trainerId, userId, conv, {via: 'button'})
          const fresh = this.conversationByChatId(conv.chatId)
          return {ok: true, message: `Вы вошли в беседу «${fresh.title}»: <#${fresh.threadId}>.`}
        } catch (error) {
          // Не раскрываем название закрытой беседы, если доступа нет.
          return {ok: false, message: 'Беседа не найдена или недоступна.'}
        }
      }
      if (decision === 'leave') {
        if (conv.general) return {ok: true, message: 'Из общего чата выходить не нужно: он открыт всегда.'}
        return this.withChatLock(conv.chatId, async () => {
          const fresh = this.conversationByChatId(conv.chatId)
          if (!fresh || fresh.status !== 'open') return {ok: false, message: 'Беседа не найдена или недоступна.'}
          const members = await this.membersOf(fresh)
          if (!members.includes(trainerId)) return {ok: false, message: 'Беседа не найдена или недоступна.'}
          if (fresh.threadId) await this.discord.removeThreadMember(fresh.threadId, userId).catch(() => {})
          await this.kernel.leave(fresh.chatId, trainerId).catch(() => {})
          if (this.state.activeChats[trainerId] === fresh.chatId) this.state.activeChats[trainerId] = this.state.general.chatId
          const remaining = await this.kernel.members(fresh.chatId).catch(() => [])
          if (fresh.ownerId === trainerId) fresh.ownerId = remaining[0] ?? null
          if (!remaining.length) {
            fresh.status = 'archived'
            fresh.archivedAt = this.now()
            await this.archiveThread(fresh)
            this.revokePendingInvites((invite) => invite.chatId === fresh.chatId)
          }
          await this.store.save()
          return {ok: true, message: `Вы вышли из беседы «${fresh.title}».`}
        })
      }
    }
    throw new Error('Неизвестная кнопка')
  }

  // --- Вспомогательное для тестового режима ---------------------------------

  async simulateIncomingPlayer({discordUserId, channelId, text, messageId = newId('msg'), username = 'Тренер'}) {
    const author = {id: discordUserId, username, global_name: username}
    return this.handleMessageCreate({
      id: messageId, channel_id: channelId ?? this.state.channelId, guild_id: this.state.guildId,
      author, member: {user: author, nick: username}, content: text, mentions: [],
    })
  }

  async pickResponders(conv, {messageId, text, senderId, senderIsHuman = true, signal} = {}) {
    const members = await this.membersOf(conv)
    return this.router.route({
      chatId: conv.chatId, messageId: messageId ?? newId('route'), text, senderId,
      senderIsHuman, members, recent: this.recentLines(conv.chatId),
      activity: this.state.activity, signal,
    })
  }

  // --- Внимание в общем канале и группах Mesh (единый выбор с Kazusa) -------

  attentionConversation(chatId) {
    if (!chatId) return undefined
    if (chatId === this.state.general.chatId) return this.generalConversation()
    const conv = this.state.conversations[chatId]
    return conv?.kind === 'group' ? conv : undefined
  }

  attentionText(delivery) {
    const params = delivery?.params ?? {}
    if (params.type === 'sticker') return `[стикер: ${params.sticker?.name ?? 'sticker'}]`
    return cleanText(params.text ?? delivery?.text ?? '', 500)
  }

  async pruneRouting() {
    // Решение по id доставки не зависит от времени: повторная доставка и
    // перезапуск получают тот же состав. Ограничиваем только размер журнала.
    let changed = false
    const keep = []
    for (const [id, value] of Object.entries(this.state.routing ?? {})) {
      const at = Number(value?.at ?? 0)
      if (!Array.isArray(value?.allowed)) {
        delete this.state.routing[id]
        changed = true
      } else keep.push([id, at])
    }
    if (keep.length > 1200) {
      keep.sort((a, b) => b[1] - a[1])
      for (const [id] of keep.slice(1200)) {
        delete this.state.routing[id]
        changed = true
      }
    }
    return changed
  }

  /**
   * Решение, кого из участников немедленно уведомить через Perception.
   * Общая история уже записана Messaging для всех; здесь только выбор
   * получателей немедленной реакции (0..2). Решение сохраняется по id
   * доставки, поэтому повтор после перезапуска не выбирает заново.
   */
  async selectImmediateRecipients(delivery, {isSimulated, task} = {}) {
    if (!delivery?.chatId || !this.attentionConversation(delivery.chatId)) return null
    const existing = this.routingInFlight.get(delivery.id)
    if (existing) return existing
    const run = this.computeImmediateRecipients(delivery, {isSimulated, task}).finally(() => {
      this.routingInFlight.delete(delivery.id)
    })
    this.routingInFlight.set(delivery.id, run)
    return run
  }

  async computeImmediateRecipients(delivery, {isSimulated, task} = {}) {
    const now = this.now()
    await this.pruneRouting(now)
    const cached = this.state.routing[delivery.id]
    if (cached && Array.isArray(cached.allowed)) return [...cached.allowed]

    const chatId = delivery.chatId
    const text = this.attentionText(delivery)
    const maxHard = Math.max(0, Math.min(2, Number(this.config.router.maxResponders ?? 2)))
    const audience = [...new Set(Array.isArray(delivery.audience) ? delivery.audience : [])]
    const candidateIds = audience.filter((id) => id !== delivery.sender && this.roster.character(id))

    // Кто реально может ответить сейчас: на сцене, не спит, не тренер.
    const probe = new Map()
    for (const id of candidateIds) {
      let simulated = true
      if (typeof isSimulated === 'function') {
        try { simulated = Boolean(await isSimulated(id)) } catch { simulated = true }
      }
      if (!simulated) continue
      let record = null
      if (typeof task === 'function') {
        try { record = await task(id) } catch { record = null }
      }
      const type = String(record?.type ?? '').toLowerCase()
      const status = type === 'sleeping' ? 'sleeping' : (type && !['free', 'idle', 'online'].includes(type) ? 'busy' : 'online')
      probe.set(id, {status, taskType: type || null})
    }

    const log = Array.isArray(this.state.attention[chatId]) ? [...this.state.attention[chatId]] : []
    const known = log.some((entry) => entry.deliveryId === delivery.id)
    if (!known) {
      log.push({
        deliveryId: delivery.id,
        sender: delivery.sender,
        senderIsCharacter: Boolean(this.roster.character(delivery.sender)),
        at: Number(delivery.timestamp ?? now),
        text: text.slice(0, 220),
      })
      if (log.length > 12) log.splice(0, log.length - 12)
    }
    this.state.attention[chatId] = log
    const prior = log.filter((entry) => entry.deliveryId !== delivery.id)
    const recent = prior.slice(-6).map((entry) => ({
      senderId: entry.sender,
      senderName: this.nameOf(entry.sender),
      text: entry.text ?? '',
    }))

    const senderIsCharacter = Boolean(this.roster.character(delivery.sender))
    let consecutiveCharacters = 0
    for (let i = log.length - 1; i >= 0; i -= 1) {
      if (!log[i].senderIsCharacter) break
      consecutiveCharacters += 1
    }
    // Цепочка ботов: человек → бот1 → бот2, после второй реплики персонажа
    // без нового сообщения человека реакций больше нет.
    if (senderIsCharacter && consecutiveCharacters >= 2) {
      this.state.routing[delivery.id] = {allowed: [], at: now}
      await this.store.save()
      return []
    }

    const cap = senderIsCharacter ? Math.min(1, maxHard) : maxHard
    if (cap <= 0 || probe.size === 0) {
      this.state.routing[delivery.id] = {allowed: [], at: now}
      await this.store.save()
      return []
    }

    const activity = {}
    for (const id of candidateIds) {
      const base = this.state.activity[id] ?? {}
      const probed = probe.get(id)
      activity[id] = {
        status: probed ? probed.status : 'offline',
        activeChatId: this.state.activeChats[id] ?? base.activeChatId ?? null,
        lastSpokeAt: Math.max(Number(base.lastSpokeAt ?? 0), Number(base.lastSelectedAt ?? 0)),
        lastSeenAt: Number(base.lastSeenAt ?? 0),
      }
    }
    const routable = [...probe.keys()]
    let allowed = []
    if (routable.length) {
      const routed = await this.router.route({
        chatId,
        messageId: delivery.id,
        text,
        senderId: delivery.sender,
        senderIsHuman: !senderIsCharacter,
        members: routable,
        recent,
        activity,
        maxResponders: cap,
      })
      allowed = [...new Set(routed.responders)]
        .filter((id) => routable.includes(id))
        .slice(0, cap, 2)
    }
    this.state.routing[delivery.id] = {allowed, at: now}
    for (const id of allowed) {
      this.state.activity[id] = {
        ...(this.state.activity[id] ?? {}),
        lastSelectedAt: now,
        lastSelectedChatId: chatId,
      }
    }
    await this.pruneRouting(now)
    await this.store.save()
    return allowed
  }

  /**
   * Шлюз для Messaging.notifyCopy: true — передать стимул в Perception,
   * false — оставить сообщение только в общей истории (без принудительного хода).
   */
  async shouldNotifyNow(delivery, copyAgentId, probes = {}) {
    if (!delivery?.chatId || !this.attentionConversation(delivery.chatId)) return true
    if (!this.roster.character(copyAgentId)) return false
    if (copyAgentId === delivery.sender) return false
    const allowed = await this.selectImmediateRecipients(delivery, probes)
    return Array.isArray(allowed) && allowed.includes(copyAgentId)
  }

  close() { return this.store.flush() }
}

// --- Сборка живого рантайма из конфигурационного файла ----------------------

/**
 * Загружает конфиг, поднимает сервис, шлюз и (при необходимости) HTTP-сервер
 * раздачи аватарок. Токен берётся только из переменной окружения.
 */
export async function startMeshRuntime({
  configPath, token, kernel, decide, logger = () => {}, discordFactory, gatewayFactory,
}) {
  const fsPath = path.resolve(configPath)
  const config = JSON.parse(fs.readFileSync(fsPath, 'utf8').replace(/^\uFEFF/, ''))
  const root = config.projectRoot ? path.resolve(path.dirname(fsPath), config.projectRoot) : path.resolve(path.dirname(fsPath), '..')
  const {loadRoster} = await import('./roster.mjs')
  const roster = loadRoster(root)
  const statePath = path.resolve(root, config.statePath ?? '.local/discord-mesh/state.json')
  const linkCodesPath = path.resolve(root, config.linkCodesPath ?? '.local/discord-mesh/link-codes.json')
  const localDir = path.resolve(root, '.local')
  for (const [label, file] of [['statePath', statePath], ['linkCodesPath', linkCodesPath]]) {
    if (file !== localDir && !file.startsWith(localDir + path.sep)) {
      throw new Error(`${label} должен находиться внутри .local проекта Shiokaze (там хранятся секреты вебхука и коды)`)
    }
  }
  const {DiscordRest} = await import('./client.mjs')
  const {DiscordGateway} = await import('./gateway.mjs')
  const discord = discordFactory ? discordFactory({token, config}) : new DiscordRest({token})
  const gateway = gatewayFactory ? gatewayFactory({token, config}) : new DiscordGateway({token, logger})
  const service = new DiscordMeshService({
    config: {...config, ...(decide ? {decide} : {}), guildId: config.guildId ?? null, channelId: config.channelId ?? null},
    roster, kernel, discord, statePath, linkCodesPath, logger,
  })
  await service.init()
  if (!service.state.roleCommand && discord.getCurrentApplication) {
    const app = await discord.getCurrentApplication()
    await service.registerApplicationCommands(app.id)
    service.state.roleCommand = true
    await service.store.save()
  }
  gateway.on('dispatch', (name, data) => {
    service.handleDispatch(name, data).catch((error) => logger(`Dispatch ${name}: ${String(error)}`))
  })
  gateway.on('fatal', (error) => logger(`Gateway остановлен: ${error.message}`))
  await gateway.connect()
  let assetServer = null
  if (Number(config.assetPort) > 0) {
    assetServer = await startAssetServer({roster, port: Number(config.assetPort), logger})
  }
  return {service, gateway, roster, config, root, assetServer}
}

/** Мини-сервер для публичной раздачи avatar.png из workspaces (только /avatars/<id>.png). */
export async function startAssetServer({roster, port, host = '0.0.0.0', logger = () => {}}) {
  const http = await import('node:http')
  const server = http.createServer((req, res) => {
    try {
      const match = /^\/avatars\/([a-z0-9_]+)\.png(?:\?.*)?$/.exec(req.url ?? '')
      const c = match ? roster.character(match[1]) : undefined
      if (!c) {
        res.writeHead(404, {'Content-Type': 'text/plain'})
        res.end('not found')
        return
      }
      const data = fs.readFileSync(c.avatarFile)
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': data.length,
        'Cache-Control': 'public, max-age=3600',
        ETag: `"${c.avatarHash}"`,
      })
      res.end(data)
    } catch {
      res.writeHead(500, {'Content-Type': 'text/plain'})
      res.end('error')
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => resolve())
  })
  const address = server.address()
  const actualPort = typeof address === 'object' && address ? address.port : port
  logger(`Сервер аватарок слушает ${host}:${actualPort}`)
  return {server, port: actualPort, url: `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${actualPort}`, close: () => new Promise((r) => server.close(r))}
}
