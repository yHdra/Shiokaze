// Надёжное локальное состояние Discord-мессенджера.
// Файл состояния лежит только в .local/ и никогда не коммитится.
import fs from 'node:fs'
import path from 'node:path'
import {randomBytes, randomUUID} from 'node:crypto'

export function newId(prefix = 'id') {
  return `${prefix}_${randomBytes(9).toString('base64url')}`
}

export function emptyState() {
  return {
    version: 2,
    guildId: null,
    categoryId: null,
    channelId: null,
    webhookId: null,
    webhookToken: null,
    webhookName: 'Shiokaze',
    general: {chatId: null, title: 'общий'},
    conversations: {},
    invites: {},
    links: {discordToTrainer: {}, trainerToDiscord: {}, names: {}},
    activeChats: {},
    activity: {},
    counters: {},
    routing: {},
    attention: {},
    createdAt: null,
    updatedAt: null,
  }
}

/**
 * Миграция старого состояния: у групп до версии 2 не было поля access.
 * Любая такая группа считается invitation-only, даже если раньше считалась
 * «открытой» по умолчанию. Явно открытой может быть только access: "open".
 */
function normalize(raw) {
  const base = emptyState()
  if (!raw || typeof raw !== 'object') return base
  const conversations = {}
  for (const [id, conv] of Object.entries(raw.conversations ?? {})) {
    if (!conv || typeof conv !== 'object') continue
    conversations[id] = {
      ...conv,
      status: conv.status === 'archived' ? 'archived' : 'open',
      access: conv.access === 'open' ? 'open' : 'invite',
    }
  }
  return {
    ...base,
    ...raw,
    version: 2,
    general: {...base.general, ...(raw.general ?? {})},
    conversations,
    invites: {...(raw.invites ?? {})},
    links: {
      discordToTrainer: {...(raw.links?.discordToTrainer ?? {})},
      trainerToDiscord: {...(raw.links?.trainerToDiscord ?? {})},
      names: {...(raw.links?.names ?? {})},
    },
    activeChats: {...(raw.activeChats ?? {})},
    activity: {...(raw.activity ?? {})},
    counters: {...(raw.counters ?? {})},
    routing: {...(raw.routing ?? {})},
    attention: {...(raw.attention ?? {})},
  }
}

export class JsonStateStore {
  constructor(file) {
    this.file = path.resolve(file)
    this.data = emptyState()
    this.loaded = false
    this.queue = Promise.resolve()
  }

  load() {
    if (this.loaded) return this.data
    try {
      if (fs.existsSync(this.file)) {
        this.data = normalize(JSON.parse(fs.readFileSync(this.file, 'utf8')))
      } else {
        this.data = emptyState()
      }
    } catch (error) {
      // Повреждённый файл не затираем молча: сохраняем копию и начинаем с чистого.
      if (fs.existsSync(this.file)) {
        try { fs.copyFileSync(this.file, `${this.file}.corrupt-${Date.now()}`) } catch {}
      }
      this.data = emptyState()
    }
    this.loaded = true
    return this.data
  }

  save() {
    this.data.updatedAt = new Date().toISOString()
    const run = this.queue.then(() => {
      fs.mkdirSync(path.dirname(this.file), {recursive: true})
      const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), {mode: 0o600})
      fs.renameSync(tmp, this.file)
    })
    this.queue = run.catch(() => {})
    return run
  }

  async update(mutator) {
    this.load()
    const result = await mutator(this.data)
    await this.save()
    return result
  }

  async flush() {
    await this.queue
  }
}

/**
 * Одноразовые коды привязки тренеров. CLI пишет их в отдельный файл,
 * работающий плагин читает и погашает при `/link`.
 */
export class LinkCodeStore {
  constructor(file) {
    this.file = path.resolve(file)
    this.queue = Promise.resolve()
  }

  read() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
    } catch {
      return {}
    }
  }

  writeSync(data) {
    fs.mkdirSync(path.dirname(this.file), {recursive: true})
    const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), {mode: 0o600})
    fs.renameSync(tmp, this.file)
  }

  /** Межпроцессная блокировка (CLI и плагин Kazusa работают с одним файлом). */
  async withLock(work) {
    const lock = `${this.file}.lock`
    fs.mkdirSync(path.dirname(this.file), {recursive: true})
    const started = Date.now()
    for (;;) {
      try {
        const fd = fs.openSync(lock, 'wx', 0o600)
        fs.closeSync(fd)
        break
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error
        try {
          const stat = fs.statSync(lock)
          if (Date.now() - stat.mtimeMs > 30_000) {
            fs.unlinkSync(lock)
            continue
          }
        } catch {}
        if (Date.now() - started > 5000) throw new Error('Файл кодов привязки занят другим процессом')
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
    }
    try {
      return await work()
    } finally {
      try { fs.unlinkSync(lock) } catch {}
    }
  }

  /** Вся операция чтения-проверки-записи сериализуется и в процессе, и между процессами. */
  enqueue(work) {
    const run = this.queue.then(() => this.withLock(work))
    this.queue = run.then(() => {}, () => {})
    return run
  }

  async write(data) {
    this.writeSync(data)
  }

  issue(trainerId, {now = Date.now(), ttlMs = 10 * 60 * 1000, code} = {}) {
    return this.enqueue(async () => {
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
      let value = code
      if (!value) {
        const bytes = randomBytes(8)
        value = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
      }
      value = value.toUpperCase()
      const data = this.read()
      for (const [key, entry] of Object.entries(data)) {
        if (entry.expiresAt < now || entry.usedAt) delete data[key]
      }
      data[value] = {trainerId, createdAt: now, expiresAt: now + ttlMs, usedAt: null}
      this.writeSync(data)
      return {code: value, expiresAt: now + ttlMs, trainerId}
    })
  }

  redeem(code, {now = Date.now()} = {}) {
    return this.enqueue(async () => {
      const key = String(code ?? '').trim().toUpperCase()
      if (!/^[A-Z0-9]{8}$/.test(key)) return {ok: false, reason: 'invalid'}
      const data = this.read()
      const entry = data[key]
      if (!entry) return {ok: false, reason: 'missing'}
      if (entry.usedAt) return {ok: false, reason: 'used'}
      if (entry.expiresAt < now) {
        delete data[key]
        this.writeSync(data)
        return {ok: false, reason: 'expired'}
      }
      entry.usedAt = now
      this.writeSync(data)
      return {ok: true, trainerId: entry.trainerId}
    })
  }
}

export function newInviteId() {
  return `inv_${randomBytes(8).toString('base64url')}`
}

export function newConversationId() {
  return randomUUID()
}
