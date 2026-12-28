// Локальное ядро для тестового режима и демонстрации.
// Повторяет контракт живого адаптера Kazusa, не запуская языковые модели.
import {randomUUID} from 'node:crypto'

export class FakeKernel {
  constructor({now = () => Date.now()} = {}) {
    this.now = now
    this.chats = new Map()
    this.sink = () => {}
    this.notifications = []
    this.onNotification = null
    this.onPlayer = null
    this.sequence = 0
    this.generalId = null
  }

  setSink(sink) { this.sink = sink }

  #id() { return `group:${randomUUID().replaceAll('-', '').slice(0, 10)}` }

  #requireChat(chatId) {
    const chat = this.chats.get(chatId)
    if (!chat) throw new Error(`Беседа ${chatId} не найдена`)
    if (chat.archived) throw new Error('Беседа в архиве')
    return chat
  }

  async ensureGeneral(characterIds, preferredId = null) {
    if (preferredId && this.chats.has(preferredId)) {
      const existing = this.chats.get(preferredId)
      for (const id of characterIds) existing.members.add(id)
      this.generalId = preferredId
      return preferredId
    }
    if (!preferredId && this.generalId && this.chats.has(this.generalId)) {
      const existing = this.chats.get(this.generalId)
      for (const id of characterIds) existing.members.add(id)
      return this.generalId
    }
    this.generalId = preferredId ?? 'group:general'
    this.chats.set(this.generalId, {
      id: this.generalId, title: 'общий', ownerId: null, general: true, archived: false,
      members: new Set(characterIds), history: [], reads: new Map(), createdAt: this.now(),
    })
    return this.generalId
  }

  async members(chatId) {
    const chat = this.chats.get(chatId)
    return chat ? [...chat.members] : []
  }

  async chatTitle(chatId) {
    return this.chats.get(chatId)?.title ?? null
  }

  async createChat(actorId, title) {
    const chatId = this.#id()
    this.chats.set(chatId, {
      id: chatId, title, ownerId: actorId, general: false, archived: false,
      members: new Set([actorId]), history: [], reads: new Map(), createdAt: this.now(),
    })
    return chatId
  }

  async addMember(chatId, memberId) {
    const chat = this.#requireChat(chatId)
    chat.members.add(memberId)
    return [...chat.members]
  }

  async leave(chatId, memberId) {
    const chat = this.chats.get(chatId)
    if (chat) chat.members.delete(memberId)
  }

  async removeMember(chatId, actorId, targetId) {
    const chat = this.chats.get(chatId)
    if (!chat) throw new Error('Беседа не найдена')
    if (chat.ownerId !== actorId) throw new Error('Удалять участников может только создатель беседы')
    chat.members.delete(targetId)
    return [...chat.members]
  }

  async rename(actorId, chatId, title) {
    const chat = this.chats.get(chatId)
    if (!chat) throw new Error('Беседа не найдена')
    if (!chat.members.has(actorId)) throw new Error('Вы не участник этой беседы')
    chat.title = title
  }

  async readUnread(actorId, chatId) {
    const chat = this.chats.get(chatId)
    if (!chat) throw new Error('Беседа не найдена')
    if (!chat.members.has(actorId)) throw new Error('Вы не участник этой беседы')
    if (chat.general) {
      // В общем канале непрочитанные не копятся бесконечно: показываем последние.
      return chat.history.slice(-20).filter((line) => line.senderId !== actorId).map((line) => ({...line}))
    }
    const from = chat.reads.get(actorId) ?? 0
    const lines = chat.history.slice(from).filter((line) => line.senderId !== actorId).map((line) => ({...line}))
    chat.reads.set(actorId, chat.history.length)
    return lines
  }

  async #push(chat, line, emit) {
    chat.history.push(line)
    if (emit) await this.sink({...line})
  }

  async sendMessage(actorId, chatId, text, {requestId} = {}) {
    const chat = this.#requireChat(chatId)
    if (!chat.members.has(actorId)) throw new Error('Вы не участник этой беседы')
    const line = {
      id: requestId ?? `fake-${++this.sequence}`,
      chatId, sender: actorId, senderName: actorId, text, type: 'speech',
      timestamp: this.now(), byPlayer: false,
    }
    await this.#push(chat, line, true)
    return {messageId: line.id, chatId}
  }

  async sendSticker(actorId, chatId, sticker, {requestId} = {}) {
    const chat = this.#requireChat(chatId)
    if (!chat.members.has(actorId)) throw new Error('Вы не участник этой беседы')
    const line = {
      id: requestId ?? `fake-${++this.sequence}`,
      chatId, sender: actorId, senderName: actorId, text: '', type: 'sticker', sticker,
      timestamp: this.now(), byPlayer: false,
    }
    await this.#push(chat, line, true)
    return {messageId: line.id, chatId}
  }

  async onPlayerMessage({chatId, trainerId, trainerName, text, discordMessageId}) {
    const chat = this.#requireChat(chatId)
    if (!chat.members.has(trainerId)) throw new Error('Тренер не участник беседы')
    const line = {
      id: `discord:${discordMessageId}`, chatId, sender: trainerId, senderName: trainerName,
      text, type: 'speech', timestamp: this.now(), byPlayer: true,
    }
    await this.#push(chat, line, false)
    if (this.onPlayer) await this.onPlayer({chat, line})
    return {messageId: line.id}
  }

  async notifyInvitation(actorId, info) {
    const item = {actorId, at: this.now(), ...info}
    this.notifications.push(item)
    if (this.onNotification) await this.onNotification(item)
  }

  /** Служебный помощник тестов: последние строки беседы. */
  history(chatId) { return [...(this.chats.get(chatId)?.history ?? [])] }
}
