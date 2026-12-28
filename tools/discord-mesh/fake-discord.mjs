// Фальшивый Discord для локальных тестов и демонстрации.
// Повторяет только те вызовы REST, которые использует сервис.
import {DiscordApiError} from './client.mjs'

export class FakeDiscord {
  constructor({guildId = '100000000000000001', botId = '200000000000000001', appId = '300000000000000001', permissions = null, guild = null} = {}) {
    this.guildId = guildId
    this.botId = botId
    this.appId = appId
    this.generalChannelId = '400000000000000001'
    this.categoryId = null
    this.channels = new Map()
    this.channels.set(this.generalChannelId, {
      id: this.generalChannelId, type: 0, name: 'общий', guild_id: guildId, parent_id: null,
      permission_overwrites: [],
    })
    this.guild = guild ?? {
      id: guildId, name: 'Академия Трэйсен', owner_id: '900000000000000001',
      roles: [
        {id: guildId, name: '@everyone', permissions: permissions ?? '0'},
        {id: '800000000000000001', name: 'Shiokaze', permissions: permissions ?? String((1n << 0n) | (1n << 4n) | (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 15n) | (1n << 16n) | (1n << 6n) | (1n << 29n) | (1n << 31n) | (1n << 34n) | (1n << 36n) | (1n << 38n))},
      ],
    }
    this.member = {
      user: {id: botId, username: 'ShiokazeBot', bot: true},
      roles: ['800000000000000001'],
      permissions: permissions ?? undefined,
    }
    this.webhooks = new Map()
    this.threads = new Map()
    this.threadMembers = new Map()
    this.commands = []
    this.webhookCalls = []
    this.channelMessages = []
    this.dms = new Map()
    this.interactions = []
    this.reactions = []
    this.modifications = []
    this.calls = []
    this.nextId = 500000000000000000n
    this.failThreadWebhook = null
    this.failNextWebhook = false
    this.threadCounter = 0
  }

  #id() { this.nextId += 1n; return this.nextId.toString() }

  async getCurrentUser() { return {id: this.botId, username: 'ShiokazeBot', bot: true} }
  async getCurrentApplication() { return {id: this.appId, name: 'Shiokaze'} }

  async getGuild(guildId) {
    if (guildId !== this.guildId) throw new DiscordApiError(404, {message: 'Unknown Guild'}, 'GET', '/guilds')
    return structuredClone(this.guild)
  }

  async getGuildMember(guildId, userId = '@me') {
    if (guildId !== this.guildId) throw new DiscordApiError(404, {message: 'Unknown Guild'}, 'GET', '/members')
    if (userId === '@me' || userId === this.botId) return structuredClone(this.member)
    return {user: {id: userId, username: `user-${userId}`}, roles: []}
  }

  async getGuildRoles(guildId) { return structuredClone(this.guild.roles ?? []) }

  async getGuildChannels(guildId) {
    if (guildId !== this.guildId) throw new DiscordApiError(404, {message: 'Unknown Guild'}, 'GET', '/channels')
    return [...this.channels.values()].map((c) => structuredClone(c))
  }

  async createGuildChannel(guildId, payload) {
    const channel = {id: this.#id(), guild_id: guildId, type: payload.type ?? 0, name: payload.name, parent_id: payload.parent_id ?? null, permission_overwrites: [], ...payload}
    this.channels.set(channel.id, channel)
    if (channel.type === 4) this.categoryId = channel.id
    if (channel.type === 0 && !this.generalChannelId) this.generalChannelId = channel.id
    this.calls.push({method: 'createGuildChannel', payload})
    return structuredClone(channel)
  }

  async modifyChannel(channelId, payload) {
    this.modifications.push({channelId, ...payload})
    const thread = this.threads.get(channelId)
    if (thread) {
      thread.thread_metadata = {...thread.thread_metadata, ...(payload.archived !== undefined ? {archived: payload.archived} : {}), ...(payload.auto_archive_duration !== undefined ? {auto_archive_duration: payload.auto_archive_duration} : {})}
      if (payload.name) thread.name = payload.name
      return structuredClone(thread)
    }
    const channel = this.channels.get(channelId)
    if (channel) Object.assign(channel, payload)
    return structuredClone(channel ?? {id: channelId, ...payload})
  }

  async getChannel(channelId) {
    const value = this.channels.get(channelId) ?? this.threads.get(channelId)
    if (!value) throw new DiscordApiError(404, {message: 'Unknown Channel'}, 'GET', '/channels')
    return structuredClone(value)
  }

  async getWebhooks(channelId) {
    return [...this.webhooks.values()].filter((w) => w.channel_id === channelId).map((w) => structuredClone(w))
  }

  async createWebhook(channelId, payload) {
    const hook = {id: this.#id(), channel_id: channelId, token: `wh-token-${this.#id()}`, application_id: this.appId, name: payload.name}
    this.webhooks.set(hook.id, hook)
    this.calls.push({method: 'createWebhook', payload})
    return structuredClone(hook)
  }

  async executeWebhook(webhookId, webhookToken, options = {}) {
    const hook = this.webhooks.get(webhookId)
    if (!hook || hook.token !== webhookToken) throw new DiscordApiError(401, {message: 'Invalid Webhook Token'}, 'POST', '/webhooks')
    if (options.threadId && this.failThreadWebhook) {
      throw new DiscordApiError(this.failThreadWebhook.status ?? 403, {message: this.failThreadWebhook.message ?? 'Cannot execute in thread', code: this.failThreadWebhook.code}, 'POST', '/webhooks')
    }
    if (this.failNextWebhook) {
      this.failNextWebhook = false
      throw new DiscordApiError(500, {message: 'temporary'}, 'POST', '/webhooks')
    }
    const message = {
      id: this.#id(), channel_id: options.threadId ?? this.generalChannelId,
      webhook_id: webhookId, author: {username: options.username, bot: true},
      content: options.content ?? '', username: options.username,
      avatar_url: options.avatarUrl, thread_id: options.threadId,
      file: options.file ? {name: options.file.name, data: Buffer.from(options.file.data), contentType: options.file.contentType} : undefined,
      allowed_mentions: options.allowedMentions, at: Date.now(),
    }
    this.webhookCalls.push(message)
    return {id: message.id, channel_id: message.channel_id, webhook_id: webhookId, content: message.content, username: message.username}
  }

  async startPrivateThread(channelId, {name, autoArchiveDuration = 1440, invitable = false} = {}) {
    this.threadCounter += 1
    const id = this.#id()
    const thread = {
      id, type: 12, guild_id: this.guildId, parent_id: channelId, name,
      owner_id: this.botId,
      thread_metadata: {archived: false, auto_archive_duration: autoArchiveDuration, archive_timestamp: null, locked: false, invitable},
      member: {id: this.botId},
    }
    this.threads.set(id, thread)
    this.threadMembers.set(id, new Set([this.botId]))
    this.calls.push({method: 'startPrivateThread', channelId, name, type: 12, autoArchiveDuration, invitable})
    return structuredClone(thread)
  }

  async addThreadMember(threadId, userId) {
    const set = this.threadMembers.get(threadId)
    if (!set) throw new DiscordApiError(404, {message: 'Unknown thread'}, 'PUT', '/thread-members')
    set.add(userId)
    this.calls.push({method: 'addThreadMember', threadId, userId})
    return null
  }

  async removeThreadMember(threadId, userId) {
    const set = this.threadMembers.get(threadId)
    if (set) set.delete(userId)
    this.calls.push({method: 'removeThreadMember', threadId, userId})
    return null
  }

  async createMessage(channelId, payload) {
    const msg = {id: this.#id(), channel_id: channelId, content: payload.content ?? '', components: payload.components, allowed_mentions: payload.allowed_mentions, at: Date.now()}
    this.channelMessages.push(msg)
    return msg
  }

  async addReaction(channelId, messageId, emoji) {
    this.reactions.push({channelId, messageId, emoji})
    return null
  }

  async createDM(userId) {
    if (!this.dms.has(userId)) this.dms.set(userId, {id: `dm-${userId}`, recipient_id: userId})
    return this.dms.get(userId)
  }

  async listGlobalCommands(applicationId) {
    return structuredClone(this.commands)
  }

  async createGlobalCommand(applicationId, command) {
    const found = {id: this.#id(), application_id: applicationId, ...structuredClone(command)}
    this.commands.push(found)
    this.calls.push({method: 'createGlobalCommand', applicationId, name: command.name})
    return structuredClone(found)
  }

  async editGlobalCommand(applicationId, commandId, command) {
    const at = this.commands.findIndex((c) => c.id === commandId)
    if (at < 0) throw new DiscordApiError(404, {message: 'Unknown command'}, 'PATCH', '/commands')
    this.commands[at] = {...this.commands[at], ...structuredClone(command)}
    this.calls.push({method: 'editGlobalCommand', applicationId, commandId, name: command.name})
    return structuredClone(this.commands[at])
  }

  async registerGlobalCommands(applicationId, commands) {
    this.commands = structuredClone(commands).map((c) => ({id: c.id ?? this.#id(), ...c}))
    this.calls.push({method: 'registerGlobalCommands', applicationId, commands})
    return structuredClone(this.commands)
  }

  async respondInteraction(interactionId, interactionToken, payload) {
    this.interactions.push({interactionId, interactionToken, payload: structuredClone(payload), initialPayload: structuredClone(payload)})
    return null
  }

  async editInteractionResponse(applicationId, interactionToken, payload) {
    const existing = [...this.interactions].reverse().find((item) => item.interactionToken === interactionToken && !item.edited)
    if (existing) {
      existing.payload = payload
      existing.edited = true
      existing.applicationId = applicationId
      return null
    }
    this.interactions.push({interactionToken, payload, edited: true, applicationId})
    return null
  }
}
