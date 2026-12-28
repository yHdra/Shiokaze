// Минимальный клиент Discord Gateway без внешних зависимостей.
// Использует только официальный протокол: Identify, Heartbeat, Dispatch.
import {EventEmitter} from 'node:events'

export const GatewayIntents = Object.freeze({
  Guilds: 1 << 0,
  GuildMessages: 1 << 9,
  MessageContent: 1 << 15,
})
export const DEFAULT_INTENTS =
  GatewayIntents.Guilds | GatewayIntents.GuildMessages | GatewayIntents.MessageContent

const GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json'

/** Близкие коды, при которых переподключение бессмысленно. */
export const FATAL_CLOSE_CODES = Object.freeze({
  4004: 'Discord отклонил токен бота.',
  4010: 'Недопустимый shard.',
  4011: 'Нужно шардирование.',
  4012: 'Недопустимая версия Gateway.',
  4013: 'Discord отклонил intents.',
  4014: 'Отключён Message Content Intent в Developer Portal.',
})

export class DiscordGateway extends EventEmitter {
  constructor({
    token,
    intents = DEFAULT_INTENTS,
    url = GATEWAY_URL,
    WebSocketImpl = globalThis.WebSocket,
    logger = () => {},
    reconnect = true,
    minReconnectMs = 1500,
    maxReconnectMs = 30_000,
    heartbeatJitter = true,
  } = {}) {
    super()
    if (!token) throw new Error('Не задан токен Discord')
    if (typeof WebSocketImpl !== 'function') throw new Error('WebSocket недоступен в этой среде')
    this.token = token
    this.intents = intents
    this.url = url
    this.WebSocketImpl = WebSocketImpl
    this.logger = logger
    this.reconnect = reconnect
    this.minReconnectMs = minReconnectMs
    this.maxReconnectMs = maxReconnectMs
    this.heartbeatJitter = heartbeatJitter
    this.ws = null
    this.sessionId = null
    this.sequence = null
    this.user = null
    this.applicationId = null
    this.heartbeatTimer = null
    this.heartbeatAcked = true
    this.reconnectTimer = null
    this.reconnectAttempts = 0
    this.closedByUser = false
    this.ready = false
    this.readyWaiters = []
  }

  connect() {
    this.closedByUser = false
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return Promise.resolve()
    return new Promise((resolve, reject) => {
      this.readyWaiters.push({resolve, reject})
      this.#open()
    })
  }

  #open() {
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    const ws = new this.WebSocketImpl(this.url)
    this.ws = ws
    ws.addEventListener('message', (event) => this.#onMessage(event))
    ws.addEventListener('close', (event) => this.#onClose(event))
    ws.addEventListener('error', (event) => {
      this.logger(`Gateway: ошибка соединения ${String(event?.message ?? '')}`)
    })
  }

  #resolveReady() {
    this.ready = true
    const waiters = this.readyWaiters.splice(0)
    for (const {resolve} of waiters) resolve()
  }

  #rejectReady(error) {
    const waiters = this.readyWaiters.splice(0)
    for (const {reject} of waiters) reject(error)
  }

  #onMessage(event) {
    let payload
    try {
      payload = JSON.parse(String(event.data))
    } catch {
      this.logger('Gateway: некорректный JSON')
      return
    }
    const {op, d, s, t} = payload
    if (typeof s === 'number') this.sequence = s
    if (op === 10) {
      const interval = Math.max(1000, Number(d?.heartbeat_interval ?? 41250))
      this.#startHeartbeat(interval)
      if (this.sessionId) this.#resume()
      else this.#identify()
    } else if (op === 11) {
      this.heartbeatAcked = true
    } else if (op === 1) {
      this.#sendHeartbeat()
    } else if (op === 7) {
      this.logger('Gateway: Discord просит переподключиться')
      try { this.ws?.close(4000, 'reconnect') } catch {}
    } else if (op === 9) {
      this.logger('Gateway: сессия сброшена, новая идентификация')
      this.sessionId = null
      this.sequence = null
      this.#identify()
    } else if (op === 0 && t) {
      if (t === 'READY') {
        this.sessionId = d?.session_id ?? null
        this.user = d?.user ?? null
        this.applicationId = d?.application?.id ?? d?.application_id ?? null
        this.reconnectAttempts = 0
        this.#resolveReady()
      }
      this.emit('dispatch', t, d)
      this.emit(t, d)
    }
  }

  #identify() {
    this.#send({
      op: 2,
      d: {
        token: this.token,
        intents: this.intents,
        properties: {os: 'linux', browser: 'shiokaze', device: 'shiokaze'},
        ...(this.heartbeatJitter ? {large_threshold: 50} : {}),
      },
    })
  }

  #resume() {
    this.#send({
      op: 6,
      d: {token: this.token, session_id: this.sessionId, seq: this.sequence},
    })
  }

  #startHeartbeat(interval) {
    clearInterval(this.heartbeatTimer)
    this.heartbeatAcked = true
    const first = this.heartbeatJitter ? Math.floor(Math.random() * interval) : 0
    this.firstBeat = setTimeout(() => {
      this.#sendHeartbeat()
      this.heartbeatTimer = setInterval(() => this.#sendHeartbeat(), interval)
      this.heartbeatTimer.unref?.()
    }, first)
    this.firstBeat.unref?.()
  }

  #sendHeartbeat() {
    if (this.heartbeatAcked === false) {
      // Пропущенный ACK: соединение считается мёртвым.
      try { this.ws?.close(4000, 'heartbeat timeout') } catch {}
      return
    }
    this.heartbeatAcked = false
    this.#send({op: 1, d: this.sequence})
  }

  #send(payload) {
    if (!this.ws || this.ws.readyState !== 1) return false
    try {
      this.ws.send(JSON.stringify(payload))
      return true
    } catch (error) {
      this.logger(`Gateway: не удалось отправить кадр: ${String(error)}`)
      return false
    }
  }

  #onClose(event) {
    clearInterval(this.heartbeatTimer)
    clearTimeout(this.firstBeat)
    this.heartbeatTimer = null
    this.ready = false
    const code = Number(event?.code ?? 1006)
    this.emit('close', {code, reason: event?.reason ?? ''})
    if (FATAL_CLOSE_CODES[code]) {
      this.closedByUser = true
      const error = new Error(FATAL_CLOSE_CODES[code])
      error.code = code
      this.emit('fatal', error)
      this.#rejectReady(error)
      this.logger(`Gateway: ${error.message}`)
      return
    }
    if (this.closedByUser || !this.reconnect) {
      this.#rejectReady(new Error(`Соединение Gateway закрыто (${code}) до готовности`))
      return
    }
    this.reconnectAttempts += 1
    const base = Math.min(this.maxReconnectMs, this.minReconnectMs * 2 ** Math.min(6, this.reconnectAttempts - 1))
    const delay = Math.floor(base * (0.75 + Math.random() * 0.5))
    this.logger(`Gateway: соединение закрыто (${code}), переподключение через ${delay} мс`)
    this.reconnectTimer = setTimeout(() => this.#open(), delay)
    this.reconnectTimer.unref?.()
  }

  async close() {
    this.closedByUser = true
    clearInterval(this.heartbeatTimer)
    clearTimeout(this.firstBeat)
    clearTimeout(this.reconnectTimer)
    this.heartbeatTimer = null
    this.reconnectTimer = null
    this.ready = false
    const ws = this.ws
    this.ws = null
    if (ws) {
      try { ws.close(1000, 'shutdown') } catch {}
    }
  }
}
