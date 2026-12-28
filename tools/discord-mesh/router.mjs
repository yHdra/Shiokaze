// Маршрутизация сообщений и антиспам для Discord-мессенджера.
// Решение о том, кому отвечать, принимает дешёвая decision-модель (один батч
// на сообщение) или детерминированная эвристика, если модель недоступна.
import {createHash} from 'node:crypto'

export function stableJitter(seed) {
  return createHash('sha256').update(String(seed)).digest()[0] / 255
}

function tokens(text) {
  return new Set(
    String(text ?? '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_-]+/gu, ' ')
      .split(/\s+/)
      .filter((word) => word.length >= 4),
  )
}

function intersects(a, b) {
  let count = 0
  for (const value of a) if (b.has(value)) count += 1
  return count
}

function normalizedActivity(characterId, activity) {
  const entry = activity?.[characterId]
  const status = entry?.status ?? 'online'
  return {
    status,
    lastSpokeAt: Number(entry?.lastSpokeAt ?? 0),
    lastSeenAt: Number(entry?.lastSeenAt ?? 0),
    activeChatId: entry?.activeChatId ?? null,
  }
}

/**
 * Эвристическая оценка кандидата: характер и отношения берутся из реестра
 * (links), активность — из состояния мессенджера, тема — из публичной карточки.
 */
export function scoreCandidate({character, senderId, senderIsCharacter, text, recent = [], activity, chatId, members, now, messageId}) {
  const words = tokens(text)
  let score = 0
  const lower = text.toLowerCase()
  const names = [character.name, character.short, character.id, character.nameEn].filter(Boolean)
  const mentioned = names.some((name) => {
    const needle = name.toLowerCase()
    if (needle.length <= 3) return new RegExp(`(?:^|\\W)${needle}(?:$|\\W)`, 'i').test(lower)
    return lower.includes(needle)
  })
  if (mentioned) score += 100 + (character.name.toLowerCase().length > character.short.toLowerCase().length ? 2 : 0)
  if (senderIsCharacter && character.id === senderId) return {score: -Infinity, mentioned: false}
  if (senderId && (character.links ?? []).includes(senderId)) score += 14
  if (senderIsCharacter) {
    // Если персонаж-отправитель уже говорил с этим собеседником в беседе.
    const talked = recent.some((line) => line.senderId === senderId && line.senderId !== character.id)
    if (talked) score += 3
  }
  const recentSpeakers = recent.slice(-4).map((line) => line.senderId)
  if (recentSpeakers.includes(character.id)) score += 12
  const summaryTokens = tokens(character.summary)
  score += Math.min(6, intersects(words, summaryTokens) * 2)
  const act = normalizedActivity(character.id, activity)
  if (act.status === 'sleeping' || act.status === 'offline' || act.status === 'dnd') score -= 2000
  if (act.status === 'busy') score -= 22
  if (act.activeChatId === chatId) score += 18
  if (act.activeChatId && act.activeChatId !== chatId) score -= 8
  if (act.lastSpokeAt && now - act.lastSpokeAt < 45_000) score -= 35
  if (recent.at(-1)?.senderId === character.id) score -= 45
  score += stableJitter(`${messageId}:${character.id}`) * 5
  return {score, mentioned}
}

export function naturalDelayMs(text, seed = '') {
  const chars = Array.from(String(text ?? '')).length
  return Math.min(7000, 900 + chars * 28 + Math.round(stableJitter(seed) * 650))
}

/**
 * Защита от бесконечных диалогов ботов: не больше maxConsecutiveBots сообщений
 * подряд без реплики человека и не больше maxInWindow сообщений ботов за окно.
 */
export class LoopGuard {
  constructor({maxConsecutiveBots = 4, maxInWindow = 12, windowMs = 5 * 60_000, perCharacterCooldownMs = 1200, now = Date.now} = {}) {
    this.maxConsecutiveBots = maxConsecutiveBots
    this.maxInWindow = maxInWindow
    this.windowMs = windowMs
    this.perCharacterCooldownMs = perCharacterCooldownMs
    this.now = now
    this.chats = new Map()
  }

  entries(chatId) {
    let entry = this.chats.get(chatId)
    if (!entry) {
      entry = {events: [], lastByCharacter: new Map()}
      this.chats.set(chatId, entry)
    }
    return entry
  }

  prune(entry, at) {
    entry.events = entry.events.filter((event) => at - event.at <= this.windowMs)
  }

  check(chatId, {senderId, isBot, at = this.now()}) {
    const entry = this.entries(chatId)
    this.prune(entry, at)
    if (!isBot) return {ok: true}
    const lastChar = entry.lastByCharacter.get(senderId) ?? -Infinity
    if (at - lastChar < this.perCharacterCooldownMs) {
      return {ok: false, reason: 'cooldown', message: 'Персонаж только что писал в этой беседе; нужна короткая пауза.'}
    }
    let consecutive = 0
    for (let i = entry.events.length - 1; i >= 0; i -= 1) {
      if (!entry.events[i].isBot) break
      consecutive += 1
    }
    if (consecutive + 1 > this.maxConsecutiveBots) {
      return {ok: false, reason: 'bot_streak', message: 'Слишком много реплик персонажей подряд без ответа человека. Подождите игрока.'}
    }
    const botMessages = entry.events.filter((event) => event.isBot).length
    if (botMessages + 1 > this.maxInWindow) {
      return {ok: false, reason: 'bot_flood', message: 'Слишком много сообщений персонажей за короткое время. Нужна пауза.'}
    }
    return {ok: true}
  }

  record(chatId, {senderId, isBot, at = this.now()}) {
    const entry = this.entries(chatId)
    this.prune(entry, at)
    entry.events.push({senderId, isBot, at})
    if (isBot) entry.lastByCharacter.set(senderId, at)
  }

  /** Проверить и записать одной операцией. */
  allow(chatId, event) {
    const verdict = this.check(chatId, event)
    if (!verdict.ok) return verdict
    this.record(chatId, event)
    return {ok: true}
  }
}

export class MessageRouter {
  constructor({
    roster,
    maxResponders = 2,
    decisionCandidates = 6,
    threshold = 0.55,
    heuristicMinScore = 0,
    decide = undefined,
    now = Date.now,
    cacheTtlMs = 5 * 60_000,
    logger = () => {},
  }) {
    this.roster = roster
    this.maxResponders = maxResponders
    this.decisionCandidates = decisionCandidates
    this.threshold = threshold
    this.heuristicMinScore = heuristicMinScore
    this.decide = decide
    this.now = now
    this.cacheTtlMs = cacheTtlMs
    this.logger = logger
    this.cache = new Map()
    this.stats = {decisions: 0, cacheHits: 0, fallbacks: 0}
  }

  cacheGet(key) {
    const hit = this.cache.get(key)
    if (!hit) return undefined
    if (hit.until < this.now()) {
      this.cache.delete(key)
      return undefined
    }
    return hit.ids
  }

  cacheSet(key, ids) {
    this.cache.set(key, {ids, until: this.now() + this.cacheTtlMs})
    if (this.cache.size > 250) {
      const oldest = this.cache.keys().next().value
      this.cache.delete(oldest)
    }
  }

  /**
   * Возвращает id героинь, которым стоит показать сообщение. Никогда не больше
   * maxResponders; спящие и отсутствующие не выбираются.
   */
  async route({chatId, messageId, text, senderId, senderIsHuman = true, members, recent = [], activity = {}, signal, maxResponders = this.maxResponders}) {
    const cap = Math.max(0, Math.min(this.maxResponders, Number.isFinite(maxResponders) ? maxResponders : this.maxResponders))
    const charMembers = [...new Set(members)].filter((id) => this.roster.character(id))
    const recentCompact = recent.slice(-6).map((line) => ({
      senderId: line.senderId,
      senderName: line.senderName,
      text: String(line.text ?? '').slice(0, 220),
    }))
    const activitySig = charMembers.map((id) => {
      const a = normalizedActivity(id, activity)
      return `${id}:${a.status}:${a.activeChatId ?? ''}`
    }).join('|')
    const key = `${messageId}|${cap}|${charMembers.join(',')}|${activitySig}`
    const cached = this.cacheGet(key)
    if (cached) {
      this.stats.cacheHits += 1
      return {responders: [...cached], source: 'cache', scores: []}
    }
    const now = this.now()
    const scored = charMembers
      .map((id) => {
        const character = this.roster.character(id)
        const {score, mentioned} = scoreCandidate({
          character,
          senderId,
          senderIsCharacter: !senderIsHuman && Boolean(this.roster.character(senderId)),
          text,
          recent: recentCompact,
          activity,
          chatId,
          members: charMembers,
          now,
          messageId,
        })
        return {id, character, score, mentioned}
      })
      .filter((item) => Number.isFinite(item.score) && item.score > -900)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))

    if (cap <= 0) return {responders: [], source: 'none', scores: scored.slice(0, 8)}
    const mentioned = scored.filter((item) => item.mentioned).slice(0, cap).map((item) => item.id)
    if (mentioned.length) {
      const result = {responders: mentioned, source: 'mention', scores: scored.slice(0, 8)}
      this.cacheSet(key, mentioned)
      return result
    }

    // Только разумные кандидаты попадают в дешёвую модель: максимум 6.
    const shortlist = scored
      .filter((item) => item.score >= this.heuristicMinScore)
      .slice(0, Math.max(this.decisionCandidates, cap))
    if (!shortlist.length) return {responders: [], source: 'none', scores: []}

    let chosen = []
    let source = 'heuristic'
    if (this.decide && shortlist.length) {
      try {
        this.stats.decisions += 1
        const head = shortlist.slice(0, this.decisionCandidates)
        const state = {
          chat: 'Shiokaze',
          messageFrom: senderIsHuman ? 'человек' : 'героиня',
          message: String(text).slice(0, 500),
          recent: recentCompact.slice(-4),
          candidates: head.map((item) => ({
            id: item.id,
            name: item.character.name,
            about: String(item.character.summary).slice(0, 140),
            status: normalizedActivity(item.id, activity).status,
            activeHere: normalizedActivity(item.id, activity).activeChatId === chatId,
          })),
        }
        const questions = Object.fromEntries(head.map((item) => [item.id, {
          type: 'boolean',
          instructions: 'Стоит ли этой героине ответить сейчас? Учитывай характер, отношения, занятость, сон, интерес к теме и активную беседу. Она не обязана отвечать.',
          criteria: {true: 'ответит естественно и уместно', false: 'промолчит или занята'},
        }]))
        const timeoutMs = 4000
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs)
        timer.unref?.()
        const merged = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
        let outcome
        try {
          outcome = await this.decide({state, questions}, {
            purpose: 'discord-mesh-routing',
            rubricVersion: 'discord-mesh-v1',
            timeoutMs,
            signal: merged,
          })
        } finally {
          clearTimeout(timer)
        }
        if (outcome?.status === 'ok') {
          const answers = outcome.result?.answers ?? {}
          chosen = head
            .map((item) => ({id: item.id, p: Number(answers[item.id]?.probabilityTrue ?? 0)}))
            .filter((item) => Number.isFinite(item.p) && item.p >= this.threshold)
            .sort((a, b) => b.p - a.p || a.id.localeCompare(b.id))
            .slice(0, cap)
            .map((item) => item.id)
          source = 'decision'
        } else {
          this.stats.fallbacks += 1
        }
      } catch (error) {
        this.stats.fallbacks += 1
        this.logger(`Маршрутизация: decision-модель недоступна: ${String(error)}`)
      }
    }
    if (source !== 'decision') {
      chosen = shortlist.slice(0, cap).map((item) => item.id)
    }
    this.cacheSet(key, chosen)
    return {responders: chosen, source, scores: scored.slice(0, 8)}
  }
}
