// Официальный Discord REST API v10 без внешних зависимостей.
import {Permissions, hasPermission, missingPermissions, permissionBits} from './policy.mjs'

export class DiscordApiError extends Error {
  constructor(status, body, method, route) {
    const message = body && typeof body === 'object' && 'message' in body ? body.message : String(body ?? '')
    super(`Discord API ${status}: ${message || 'ошибка запроса'}`)
    this.name = 'DiscordApiError'
    this.status = status
    this.code = body && typeof body === 'object' && 'code' in body ? body.code : undefined
    this.method = method
    this.route = route
  }
}

export class DiscordRest {
  constructor({token, fetchImpl = globalThis.fetch, baseUrl = 'https://discord.com/api/v10', maxRetries = 2, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), userAgent = 'DiscordBot (https://github.com/f1yingbanana/kazusa, 1.0) Shiokaze'}) {
    if (!token) throw new Error('Не задан токен Discord')
    if (typeof fetchImpl !== 'function') throw new Error('fetch недоступен')
    this.token = token
    this.fetchImpl = fetchImpl
    this.baseUrl = baseUrl.replace(/\/+$/, '')
    this.maxRetries = maxRetries
    this.sleep = sleep
    this.userAgent = userAgent
    this.user = null
    this.applicationId = null
    this.approximateRateLimitUntil = 0
  }

  async request(method, route, {body, form, auth = true, retries = this.maxRetries, reason} = {}) {
    let attempt = 0
    for (;;) {
      const headers = {'User-Agent': this.userAgent}
      if (auth) headers.Authorization = `Bot ${this.token}`
      if (reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(reason)
      let payload
      if (form) {
        payload = form
      } else if (body !== undefined) {
        headers['Content-Type'] = 'application/json'
        payload = JSON.stringify(body)
      }
      let response
      try {
        response = await this.fetchImpl(`${this.baseUrl}${route}`, {method, headers, body: payload})
      } catch (error) {
        if (attempt < retries) {
          attempt += 1
          await this.sleep(Math.min(2000, 150 * 2 ** attempt))
          continue
        }
        throw error
      }
      if (response.status === 429 && attempt < retries) {
        let delay = 1
        try {
          const info = await response.clone().json()
          delay = Number(info.retry_after ?? 1)
        } catch {}
        attempt += 1
        await this.sleep(Math.max(100, Math.min(10_000, delay * 1000)))
        continue
      }
      if (response.status === 204) return null
      const text = await response.text()
      let parsed = null
      if (text) {
        try { parsed = JSON.parse(text) } catch { parsed = text }
      }
      if (!response.ok) {
        throw new DiscordApiError(response.status, parsed, method, route)
      }
      return parsed
    }
  }

  async getCurrentUser() {
    if (!this.user) this.user = await this.request('GET', '/users/@me')
    return this.user
  }

  async getCurrentApplication() {
    if (!this.applicationId) {
      const app = await this.request('GET', '/applications/@me')
      this.applicationId = app.id
      return app
    }
    return {id: this.applicationId}
  }

  getGuild(guildId) { return this.request('GET', `/guilds/${guildId}`) }
  getGuildMember(guildId, userId = '@me') { return this.request('GET', `/guilds/${guildId}/members/${userId}`) }
  getGuildChannels(guildId) { return this.request('GET', `/guilds/${guildId}/channels`) }
  createGuildChannel(guildId, payload, reason) { return this.request('POST', `/guilds/${guildId}/channels`, {body: payload, reason}) }
  modifyChannel(channelId, payload, reason) { return this.request('PATCH', `/channels/${channelId}`, {body: payload, reason}) }
  getChannel(channelId) { return this.request('GET', `/channels/${channelId}`) }
  createMessage(channelId, payload) { return this.request('POST', `/channels/${channelId}/messages`, {body: payload}) }
  editMessage(channelId, messageId, payload) { return this.request('PATCH', `/channels/${channelId}/messages/${messageId}`, {body: payload}) }
  deleteMessage(channelId, messageId) { return this.request('DELETE', `/channels/${channelId}/messages/${messageId}`) }
  addReaction(channelId, messageId, emoji) {
    return this.request('PUT', `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`)
  }
  getWebhooks(channelId) { return this.request('GET', `/channels/${channelId}/webhooks`) }
  createWebhook(channelId, payload) { return this.request('POST', `/channels/${channelId}/webhooks`, {body: payload}) }
  modifyWebhookWithToken(webhookId, webhookToken, payload) {
    return this.request('PATCH', `/webhooks/${webhookId}/${webhookToken}`, {body: payload, auth: false})
  }
  getWebhookWithToken(webhookId, webhookToken) {
    return this.request('GET', `/webhooks/${webhookId}/${webhookToken}`, {auth: false})
  }

  /**
   * Выполняет вебхук. Для приватной ветки Discord требует query-параметр
   * thread_id; вебхук создаётся в родительском #общий и канала ветки не требует.
   */
  async executeWebhook(webhookId, webhookToken, {threadId, wait = true, content, username, avatarUrl, allowedMentions = {parse: []}, file, threadName} = {}) {
    const query = new URLSearchParams()
    if (wait) query.set('wait', 'true')
    if (threadId) query.set('thread_id', threadId)
    if (threadName) query.set('thread_name', threadName)
    const route = `/webhooks/${webhookId}/${webhookToken}${query.size ? `?${query}` : ''}`
    const payload = {
      ...(content ? {content} : {}),
      ...(username ? {username} : {}),
      ...(avatarUrl ? {avatar_url: avatarUrl} : {}),
      allowed_mentions: allowedMentions,
    }
    if (!file) {
      return this.request('POST', route, {body: payload, auth: false})
    }
    const form = new FormData()
    form.append('payload_json', JSON.stringify(payload))
    const bytes = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data)
    const blob = new Blob([bytes], {type: file.contentType ?? 'application/octet-stream'})
    form.append('files[0]', blob, file.name ?? 'sticker.png')
    return this.request('POST', route, {form, auth: false})
  }

  /** Создаёт приватную ветку (type 12) в текстовом канале. */
  startPrivateThread(channelId, {name, autoArchiveDuration = 1440, invitable = false, rateLimitPerUser = 0}) {
    return this.request('POST', `/channels/${channelId}/threads`, {
      body: {
        name: String(name).slice(0, 100),
        type: 12,
        invitable,
        auto_archive_duration: autoArchiveDuration,
        rate_limit_per_user: rateLimitPerUser,
      },
    })
  }
  joinThread(threadId) { return this.request('PUT', `/channels/${threadId}/thread-members/@me`) }
  addThreadMember(threadId, userId) { return this.request('PUT', `/channels/${threadId}/thread-members/${userId}`) }
  removeThreadMember(threadId, userId) { return this.request('DELETE', `/channels/${threadId}/thread-members/${userId}`) }
  getThreadMember(threadId, userId) { return this.request('GET', `/channels/${threadId}/thread-members/${userId}`) }
  getActiveThreads(guildId) { return this.request('GET', `/guilds/${guildId}/threads/active`) }
  listGuildMembers(guildId, limit = 100) { return this.request('GET', `/guilds/${guildId}/members?limit=${limit}`) }
  getGuildRoles(guildId) { return this.request('GET', `/guilds/${guildId}/roles`) }

  createDM(userId) {
    return this.request('POST', '/users/@me/channels', {body: {recipient_id: userId}})
  }
  /**
   * Регистрация команд по одной (list + create/edit), без Bulk Overwrite:
   * чужие глобальные команды того же приложения не удаляются.
   */
  listGlobalCommands(applicationId) {
    return this.request('GET', `/applications/${applicationId}/commands`)
  }
  createGlobalCommand(applicationId, command) {
    return this.request('POST', `/applications/${applicationId}/commands`, {body: command})
  }
  editGlobalCommand(applicationId, commandId, command) {
    return this.request('PATCH', `/applications/${applicationId}/commands/${commandId}`, {body: command})
  }
  /** Только для фейков/совместимости; setup использует поштучную регистрацию. */
  registerGlobalCommands(applicationId, commands) {
    return this.request('PUT', `/applications/${applicationId}/commands`, {body: commands})
  }
  respondInteraction(interactionId, interactionToken, payload) {
    return this.request('POST', `/interactions/${interactionId}/${interactionToken}/callback`, {body: payload, auth: false})
  }
  editInteractionResponse(applicationId, interactionToken, payload) {
    return this.request('PATCH', `/webhooks/${applicationId}/${interactionToken}/messages/@original`, {body: payload, auth: false})
  }
  createFollowupMessage(applicationId, interactionToken, payload) {
    return this.request('POST', `/webhooks/${applicationId}/${interactionToken}`, {body: payload, auth: false})
  }
}

// --- Вычисление прав ---------------------------------------------------------

function bits(value) {
  try { return BigInt(value ?? 0) } catch { return 0n }
}

export function computeBasePermissions(guild, member, roles = guild?.roles ?? []) {
  if (!guild || !member) return 0n
  if (guild.owner_id && member.user?.id && guild.owner_id === member.user.id) {
    return Object.values(Permissions).reduce((all, bit) => all | bit, 0n)
  }
  const everyone = roles.find((role) => role.id === guild.id)
  let result = bits(everyone?.permissions)
  if (hasPermission(result, 'Administrator')) return Object.values(Permissions).reduce((all, bit) => all | bit, 0n)
  const memberRoles = new Set(member.roles ?? [])
  for (const role of roles) {
    if (!memberRoles.has(role.id)) continue
    result |= bits(role.permissions)
  }
  if (hasPermission(result, 'Administrator')) return Object.values(Permissions).reduce((all, bit) => all | bit, 0n)
  return result
}

export function computeChannelPermissions(guild, member, channel, roles = guild?.roles ?? []) {
  const base = computeBasePermissions(guild, member, roles)
  if (hasPermission(base, 'Administrator') || (guild.owner_id && guild.owner_id === member?.user?.id)) return base
  let result = base
  const overwrites = channel?.permission_overwrites ?? []
  const apply = (overwrite) => {
    const allow = bits(overwrite.allow)
    const deny = bits(overwrite.deny)
    result = (result & ~deny) | allow
  }
  const everyone = overwrites.find((o) => o.type === 0 && o.id === guild.id)
  if (everyone) apply(everyone)
  const memberRoles = new Set(member?.roles ?? [])
  for (const overwrite of overwrites) {
    if (overwrite.type === 0 && memberRoles.has(overwrite.id)) apply(overwrite)
  }
  const own = overwrites.find((o) => o.type === 1 && o.id === member?.user?.id)
  if (own) apply(own)
  return result
}

export function checkChannelPermissions({guild, member, channel, roles, names, forSetup = false}) {
  const computed = channel
    ? computeChannelPermissions(guild, member, channel, roles)
    : computeBasePermissions(guild, member, roles)
  const missing = missingPermissions(computed, names)
  return {
    ok: missing.length === 0,
    bits: computed,
    missing,
    isAdmin: hasPermission(computed, 'Administrator'),
  }
}

export function requiredBits(names) {
  return permissionBits(names)
}
