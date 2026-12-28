// Личный мессенджер Shiokaze: реестр 26 героинь.
// Никаких копий сознания: здесь только публичные данные для Discord
// (имя, аватар, стикеры, реакции) и ссылки на существующие карточки Kazusa.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'

export const CHARACTER_COUNT = 26

const REACTIONS = [
  '🔥','🍀','⚡','🍙','💫','🎀','🌙','🍰','💪','✨','🏇','🌊','🎵','☀️','🌱',
  '🫐','🍓','🧁','⭐','🦋','🕊️','🍁','💎','🌻','🎠','🫧',
]

function sha(s) {
  return createHash('sha256').update(s).digest('hex')
}

function readSummary(cardFile) {
  if (!cardFile || !fs.existsSync(cardFile)) return ''
  const text = fs.readFileSync(cardFile, 'utf8')
  const front = /^---\s*\n([\s\S]*?)\n---/.exec(text)?.[1] ?? ''
  const summary = /^summary:\s*"?([^"\n]+)"?/m.exec(front)?.[1]?.trim() ?? ''
  return summary
}

function readStyleNote(cardFile) {
  if (!cardFile || !fs.existsSync(cardFile)) return ''
  const text = fs.readFileSync(cardFile, 'utf8')
  const inner = text.split(/^##\s+Inner voice\s*$/m)[1] ?? ''
  const paragraphs = inner.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  const style = paragraphs.find((p) => /переписк|сообщени|говорю|голос|пишу/i.test(p))
  return (style ?? '').replace(/\s+/g, ' ').slice(0, 320)
}

function stickerName(file) {
  return file.replace(/\.(png|gif|webp|jpg|jpeg)$/i, '')
}

function stickerMime(ext) {
  return ext === '.gif' ? 'image/gif' : ext === '.webp' ? 'image/webp' : 'image/png'
}

/**
 * Загружает публичный реестр из data/characters.json и world/shiokaze/workspaces.
 * Стикеры берутся строго из workspaces/<id>/stickers, аватар — из workspaces/<id>/avatar.png.
 */
export function loadRoster(root) {
  const projectRoot = path.resolve(root)
  const workspaceRoot = path.join(projectRoot, 'world', 'shiokaze', 'workspaces')
  const wikiRoot = path.join(projectRoot, 'world', 'shiokaze', 'shared', 'wiki', 'characters')
  const castFile = path.join(projectRoot, 'data', 'characters.json')
  const cast = JSON.parse(fs.readFileSync(castFile, 'utf8').replace(/^\uFEFF/, ''))
  if (!Array.isArray(cast) || cast.length !== CHARACTER_COUNT) {
    throw new Error(`Ожидалось ${CHARACTER_COUNT} героинь в data/characters.json, найдено ${Array.isArray(cast) ? cast.length : 0}`)
  }
  const ids = new Set()
  const names = new Set()
  const characters = new Map()
  for (const [index, row] of cast.entries()) {
    if (!row?.id || !row?.name_ru) throw new Error('В data/characters.json не хватает id или name_ru')
    if (ids.has(row.id)) throw new Error(`Повтор id героини: ${row.id}`)
    if (names.has(row.name_ru.toLowerCase())) throw new Error(`Повтор имени героини: ${row.name_ru}`)
    ids.add(row.id)
    names.add(row.name_ru.toLowerCase())
    const ws = path.join(workspaceRoot, row.id)
    const avatarFile = path.join(ws, 'avatar.png')
    const cardFile = path.join(wikiRoot, `${row.id}.md`)
    if (!fs.existsSync(avatarFile)) throw new Error(`Нет аватарки ${row.id}: ${path.relative(projectRoot, avatarFile)}`)
    const stickerDir = path.join(ws, 'stickers')
    if (!fs.existsSync(stickerDir)) throw new Error(`Нет папки стикеров ${row.id}`)
    const stickers = {}
    for (const file of fs.readdirSync(stickerDir).sort()) {
      const ext = path.extname(file).toLowerCase()
      if (!['.png', '.gif', '.webp', '.jpg', '.jpeg'].includes(ext)) continue
      const name = stickerName(file)
      if (!name || Object.hasOwn(stickers, name)) continue
      const filePath = path.join(stickerDir, file)
      const stat = fs.statSync(filePath)
      if (!stat.isFile()) continue
      stickers[name] = {
        name,
        file: path.relative(projectRoot, filePath).replaceAll('\\', '/'),
        ext,
        contentType: stickerMime(ext),
        bytes: stat.size,
      }
    }
    if (!Object.keys(stickers).length) throw new Error(`У героини ${row.id} нет личных стикеров`)
    const summary = readSummary(cardFile)
    const styleNote = readStyleNote(cardFile)
    const reaction = REACTIONS[index % REACTIONS.length]
    const avatarHash = sha(fs.readFileSync(avatarFile)).slice(0, 10)
    characters.set(row.id, {
      id: row.id,
      name: row.name_ru,
      short: row.short ?? row.name_ru,
      nameEn: row.name_en ?? row.name_ru,
      group: row.group ?? '',
      dorm: row.dorm ?? '',
      links: Array.isArray(row.links) ? [...row.links] : [],
      summary,
      styleNote,
      styleSource: path.relative(projectRoot, cardFile).replaceAll('\\', '/'),
      memorySource: path.relative(projectRoot, path.join(ws, 'MEMORY.md')).replaceAll('\\', '/'),
      avatarFile,
      avatarPublicPath: `/avatars/${row.id}.png`,
      avatarHash,
      stickers,
      reaction,
      reactionMime: 'emoji',
    })
  }
  // Взаимные ссылки отношений: если A указал B, это связь для маршрутизации.
  for (const c of characters.values()) {
    for (const other of c.links) {
      if (!characters.has(other)) throw new Error(`Ссылка ${c.id} ведёт на неизвестную героиню ${other}`)
    }
  }
  function character(id) {
    return characters.get(id)
  }
  function resolve(query) {
    if (typeof query !== 'string') return undefined
    const q = query.trim().toLowerCase().replace(/^@/, '')
    if (!q) return undefined
    if (characters.has(q)) return characters.get(q)
    for (const c of characters.values()) {
      if ([c.name, c.short, c.nameEn].some((v) => v.toLowerCase() === q)) return c
    }
    for (const c of characters.values()) {
      if ([c.name, c.short, c.nameEn].some((v) => v.toLowerCase().includes(q))) return c
    }
    return undefined
  }
  function sticker(characterId, name) {
    const c = characters.get(characterId)
    if (!c || typeof name !== 'string') return undefined
    const key = name.trim().replace(/^\[sticker=/, '').replace(/\]$/, '')
    if (!Object.hasOwn(c.stickers, key)) return undefined
    return c.stickers[key]
  }
  function stickerFile(characterId, name) {
    const s = sticker(characterId, name)
    if (!s) return undefined
    const base = path.join(projectRoot, 'world', 'shiokaze', 'workspaces', characterId, 'stickers')
    const full = path.resolve(projectRoot, s.file)
    const rel = path.relative(base, full)
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Недопустимый путь стикера')
    return full
  }
  function avatarUrl(characterId, publicBaseUrl) {
    const c = characters.get(characterId)
    if (!c || !publicBaseUrl) return undefined
    const base = String(publicBaseUrl).replace(/\/+$/, '')
    if (!/^https?:\/\//i.test(base)) throw new Error('publicBaseUrl должен начинаться с http:// или https://')
    return `${base}${c.avatarPublicPath}?v=${c.avatarHash}`
  }
  function publicCharacter(id) {
    const c = characters.get(id)
    if (!c) return undefined
    return {
      id: c.id,
      name: c.name,
      short: c.short,
      summary: c.summary,
      reaction: c.reaction,
      stickers: Object.keys(c.stickers),
    }
  }
  function generalMemberIds(linkedTrainerIds = []) {
    return [...characters.keys(), ...linkedTrainerIds]
  }
  return {
    root: projectRoot,
    characters,
    ids: [...characters.keys()],
    resolve,
    character,
    sticker,
    stickerFile,
    avatarUrl,
    publicCharacter,
    generalMemberIds,
  }
}

export function rosterSummary(roster) {
  return {
    count: roster.characters.size,
    characters: roster.ids.map((id) => {
      const c = roster.character(id)
      return {id: c.id, name: c.name, stickers: Object.keys(c.stickers).length, reaction: c.reaction}
    }),
  }
}
