// Проверяемая политика Discord-мессенджера: только официальный Bot API,
// минимальные права, никаких секретов в текстах для моделей.

export const TOOL_NAMES = Object.freeze([
  'create_group_chat',
  'invite_character',
  'invite_player',
  'accept_invitation',
  'decline_invitation',
  'leave_group_chat',
  'switch_chat',
  'discord_send_message',
  'send_sticker',
  'get_chat_members',
  'get_unread_messages',
  'rename_group_chat',
  'archive_group_chat',
])

export const SNOWFLAKE = /^[1-9]\d{15,19}$/
export function isSnowflake(value) {
  return typeof value === 'string' && SNOWFLAKE.test(value)
}

export const MAX_MESSAGE_CHARS = 1000
export const MAX_TITLE_CHARS = 80
export const MAX_GROUP_MEMBERS = 12
export const MAX_STICKER_BYTES = 8 * 1024 * 1024
export const MAX_ACTIVE_GROUPS = 40
export const INVITE_TTL_MS = 24 * 60 * 60 * 1000
export const LINK_CODE_TTL_MS = 10 * 60 * 1000

export function cleanText(value, max = MAX_MESSAGE_CHARS) {
  if (typeof value !== 'string') return ''
  return value
    .normalize('NFC')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)
}

export function validateTitle(value) {
  const title = cleanText(value, MAX_TITLE_CHARS + 1)
  if (!title) throw new Error('Название беседы не может быть пустым')
  if (title.length > MAX_TITLE_CHARS) throw new Error(`Название беседы длиннее ${MAX_TITLE_CHARS} знаков`)
  if (/[\u0000-\u001f]/.test(title)) throw new Error('В названии есть управляющие символы')
  assertNoSecret(title, 'Название беседы')
  return title
}

export function validateMessage(value) {
  const text = cleanText(value, MAX_MESSAGE_CHARS + 1)
  if (!text) throw new Error('Сообщение пустое')
  if (text.length > MAX_MESSAGE_CHARS) throw new Error(`Сообщение длиннее ${MAX_MESSAGE_CHARS} знаков`)
  return text
}

// Секреты и токены не должны попадать в промпты моделям и в Discord.
const SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
  /\b(?:Bot|Bearer)\s+[A-Za-z0-9._~+/=-]{16,}/i,
  /\b[MN][A-Za-z\d_-]{23,}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,}\b/, // Discord bot token
  /\bsk-[A-Za-z0-9_-]{20,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /\b(?:api[_-]?key|token|secret|password|пароль|токен)\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{12,}/i,
  /[A-Za-z0-9+/]{80,}={0,2}/,
  /\b\d{8,10}:[A-Za-z0-9_-]{30,}\b/, // Telegram bot token
]
export function containsSecretLike(value) {
  if (typeof value !== 'string') return false
  return SECRET_PATTERNS.some((rx) => rx.test(value))
}
export function assertNoSecret(value, where = 'Текст') {
  if (containsSecretLike(value)) {
    throw new Error(`${where} похож на секрет или токен и не может быть отправлен`)
  }
}

// Имена и ID героинь, которые нельзя выдавать за чужие.
export function sameId(a, b) {
  return typeof a === 'string' && typeof b === 'string' && a === b
}

// --- Права Discord ----------------------------------------------------------
export const Permissions = Object.freeze({
  CreateInstantInvite: 1n << 0n,
  KickMembers: 1n << 1n,
  BanMembers: 1n << 2n,
  Administrator: 1n << 3n,
  ManageChannels: 1n << 4n,
  ManageGuild: 1n << 5n,
  AddReactions: 1n << 6n,
  ViewAuditLog: 1n << 7n,
  ViewChannel: 1n << 10n,
  SendMessages: 1n << 11n,
  ManageMessages: 1n << 13n,
  EmbedLinks: 1n << 14n,
  AttachFiles: 1n << 15n,
  ReadMessageHistory: 1n << 16n,
  MentionEveryone: 1n << 17n,
  ManageWebhooks: 1n << 29n,
  UseApplicationCommands: 1n << 31n,
  ManageThreads: 1n << 34n,
  CreatePublicThreads: 1n << 35n,
  CreatePrivateThreads: 1n << 36n,
  SendMessagesInThreads: 1n << 38n,
})

// Минимальный набор для работы мессенджера. Administrator сюда не входит.
export const REQUIRED_RUNTIME_PERMISSIONS = Object.freeze([
  'ViewChannel',
  'SendMessages',
  'SendMessagesInThreads',
  'CreatePrivateThreads',
  'ManageThreads',
  'ReadMessageHistory',
  'EmbedLinks',
  'AttachFiles',
  'AddReactions',
  'ManageWebhooks',
  'UseApplicationCommands',
])
export const SETUP_EXTRA_PERMISSIONS = Object.freeze(['ManageChannels'])

export function requiredPermissions(options = {}) {
  const list = [...REQUIRED_RUNTIME_PERMISSIONS]
  if (options.forSetup) list.push(...SETUP_EXTRA_PERMISSIONS)
  return list
}

export function permissionBits(names) {
  let bits = 0n
  for (const name of names) {
    const bit = Permissions[name]
    if (bit === undefined) throw new Error(`Неизвестное право Discord: ${name}`)
    bits |= bit
  }
  return bits
}

export function hasPermission(bits, name) {
  const bit = Permissions[name]
  if (bit === undefined) return false
  return (bits & bit) === bit
}

export function missingPermissions(bits, names) {
  return names.filter((name) => !hasPermission(bits, name))
}

export function permissionNames(bits) {
  return Object.keys(Permissions).filter((name) => name !== 'Administrator' && hasPermission(bits, name))
}

export function safeWebhookName(name) {
  const cleaned = String(name ?? '')
    .replace(/discord|clyde/gi, (w) => `${w[0]}\u200d${w.slice(1)}`)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return Array.from(cleaned).slice(0, 80).join('') || 'Героиня'
}

export function webhookContent(text) {
  const content = cleanText(text, 2000)
  return {
    content,
    allowed_mentions: {parse: []},
  }
}

// Упоминания из Discord превращаются в читаемый текст; ID пользователей не уходят моделям.
export function readableDiscordMessage(data) {
  let content = String(data?.content ?? '')
  for (const user of data?.mentions ?? []) {
    const name = user.member?.nick ?? user.global_name ?? user.username ?? 'участник'
    content = content.replaceAll(`<@${user.id}>`, () => `@${name}`).replaceAll(`<@!${user.id}>`, () => `@${name}`)
  }
  content = content.replace(/<@&\d+>/g, '@роль').replace(/<#\d+>/g, '#канал')
  // Ответ на сообщение: подпись автора, если Discord её прислал.
  const replied = data?.referenced_message
  if (replied?.author) {
    const name = replied.webhook_id
      ? String(replied.author.username ?? '').replaceAll('\u200d', '')
      : replied.author.global_name ?? replied.author.username ?? ''
    if (name && content.trim() && !content.toLowerCase().startsWith(`@${name.toLowerCase()}`)) {
      content = `@${name} ${content}`
    }
  }
  return cleanText(content, 2000)
}
