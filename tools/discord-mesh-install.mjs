// Установщик Discord-мессенджера Shiokaze в копию движка Kazusa.
// Не трогает штатный Discord-мост (bridges/discord.ts): добавляет отдельный
// модуль src/discord-mesh и одну регистрацию в src/index.ts.
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
import {root} from './trainers.mjs'
import {TOOL_NAMES} from './discord-mesh/policy.mjs'

const RUNTIME_FILES = ['policy.mjs', 'state.mjs', 'roster.mjs', 'router.mjs', 'gateway.mjs', 'client.mjs', 'service.mjs']
const MARK = 'SHIOKAZE_DISCORD_MESH'
const read = (file) => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n')

function toolNames() {
  return TOOL_NAMES
}

export function generate(engine) {
  const pluginDir = path.resolve(engine, 'apps/kazusa/plugins/kazusa')
  const src = path.join(pluginDir, 'src')
  const targetDir = path.join(src, 'discord-mesh')
  const indexPath = path.join(src, 'index.ts')
  const manifestPath = path.join(pluginDir, 'openclaw.plugin.json')
  const messagingPath = path.join(src, 'messaging', 'messaging.ts')
  const originalIndex = read(indexPath)
  const originalManifest = read(manifestPath)
  const originalMessaging = read(messagingPath)
  if (originalIndex.includes(MARK)) throw new Error('Discord-мессенджер Shiokaze уже установлен в этот движок')

  // 1. Импорт после последнего import в index.ts.
  const importLines = [...originalIndex.matchAll(/^import[\s\S]*?from\s+"[^"]+";\s*$/gm)]
  if (!importLines.length) throw new Error('Не найдены импорты в index.ts')
  const lastImport = importLines.at(-1)
  const importAt = lastImport.index + lastImport[0].length
  const importLine = `\nimport { registerDiscordMesh } from "./discord-mesh/plugin.ts"; // ${MARK}`
  let patchedIndex = originalIndex.slice(0, importAt) + importLine + originalIndex.slice(importAt)

  // 2. Регистрация после создания Messaging.
  const anchor = '    messagingRef.current = messaging;\n'
  if (!patchedIndex.includes(anchor)) throw new Error('Не найдено место регистрации Messaging в index.ts; версия Kazusa несовместима')
  const registration = `    // ${MARK}: личный Discord-мессенджер героинь (отдельно от штатного bridges/discord.ts).
    registerDiscordMesh(api, {
      messaging,
      perception,
      clock,
      decide,
      roster: () => new Set(listAgentIds(getConfig())),
      config: () => getConfig(),
      task: (id: string) => taskman.store.lookup(id),
      simulated: (id: string) => stage.isSimulated(id),
      workspaceDir: (id: string) => api.runtime.agent.resolveAgentWorkspaceDir(getConfig(), id),
      token: process.env.SHIOKAZE_DISCORD_TOKEN ?? process.env.DISCORD_TOKEN,
    });
`
  patchedIndex = patchedIndex.replace(anchor, anchor + registration)

  // 3. Контракт инструментов в openclaw.plugin.json.
  const manifest = JSON.parse(originalManifest)
  manifest.contracts ??= {}
  manifest.contracts.tools ??= []
  for (const name of toolNames()) if (!manifest.contracts.tools.includes(name)) manifest.contracts.tools.push(name)
  const patchedManifest = JSON.stringify(manifest, null, 2) + '\n'

  // 4. Шлюз уведомлений Perception в Messaging: общая история пишется всем,
  // но немедленный ход получают только выбранные Mesh кандидаты (0..2).
  const gateAnchor = '  /** Best-effort UI signals never affect canonical acceptance or attention. */'
  const notifyAnchor = `    else if (copy.role === "user" && !copy.notified) {
      await this.deps.receive(copy.agentId, {
        id: delivery.id,
        sessionKey: copy.sessionKey,
        sender: delivery.sender,
        senderName: delivery.senderName,
        text: heardAs(delivery.params),
        timestamp: delivery.timestamp,
        ...(delivery.byPlayer
          ? {
              byPlayer: true,
              oneToOne: delivery.audience.every(
                (id) => id === delivery.sender || id === copy.agentId,
              ),
            }
          : {}),
      });
      await this.serial.enqueue("messages", async () => {
        await this.updateCopy(delivery, copy, { notified: true });
      });
    }`
  const stateAnchor = '  readonly faces: Map<string, string>;\n  initialized: boolean;'
  const statePatched = `  readonly faces: Map<string, string>;
  /** ${MARK}_GATE: общий для всех регистраций шлюз уведомлений Perception. */
  notifyGate?: (delivery: MessageDelivery, copy: MessageCopy) => Promise<boolean> | boolean;
  initialized: boolean;`
  const gateMethod = `  // ${MARK}_GATE: единый выбор кандидатов на немедленную реакцию (Shiokaze Discord Mesh).
  /** Устанавливает/снимает общий для процесса шлюз уведомлений Perception. undefined — штатное поведение. */
  public setNotifyGate(gate?: (delivery: MessageDelivery, copy: MessageCopy) => Promise<boolean> | boolean): void {
    this.shared.notifyGate = gate;
  }

`
  const notifyPatched = `    else if (copy.role === "user" && !copy.notified) {
      // ${MARK}_GATE: история уже записана всем; шлюз решает, кого уведомить сейчас.
      let notifyNow = true;
      const notifyGate = this.shared.notifyGate;
      if (notifyGate) {
        try {
          notifyNow = Boolean(await notifyGate(delivery, copy));
        } catch (error) {
          this.warn(error);
          notifyNow = false;
        }
      }
      if (notifyNow) {
        await this.deps.receive(copy.agentId, {
          id: delivery.id,
          sessionKey: copy.sessionKey,
          sender: delivery.sender,
          senderName: delivery.senderName,
          text: heardAs(delivery.params),
          timestamp: delivery.timestamp,
          ...(delivery.byPlayer
            ? {
                byPlayer: true,
                oneToOne: delivery.audience.every(
                  (id) => id === delivery.sender || id === copy.agentId,
                ),
              }
            : {}),
        });
      }
      await this.serial.enqueue("messages", async () => {
        await this.updateCopy(delivery, copy, { notified: true });
      });
    }`
  if (!originalMessaging.includes(gateAnchor) || originalMessaging.split(notifyAnchor).length !== 2 || originalMessaging.split(stateAnchor).length !== 2) {
    throw new Error('Не найдены точки шлюза уведомлений в messaging.ts; версия Kazusa несовместима')
  }
  const patchedMessaging = originalMessaging
    .replace(stateAnchor, statePatched)
    .replace(gateAnchor, gateMethod + gateAnchor)
    .replace(notifyAnchor, notifyPatched)

  const pluginSource = read(path.join(root, 'tools', 'discord-mesh-engine-plugin.ts'))
  const files = new Map()
  files.set(indexPath, patchedIndex)
  files.set(manifestPath, patchedManifest)
  files.set(messagingPath, patchedMessaging)
  files.set(path.join(targetDir, 'plugin.ts'), pluginSource)
  for (const name of RUNTIME_FILES) {
    files.set(path.join(targetDir, name), read(path.join(root, 'tools', 'discord-mesh', name)))
  }
  return {pluginDir, src, targetDir, indexPath, manifestPath, messagingPath, files, runtimeFiles: RUNTIME_FILES}
}

const norm = (file) => path.resolve(file).replaceAll('\\', '/').toLowerCase()

function virtualHost(ts, parsed, files, virtualDirs) {
  const base = ts.createCompilerHost(parsed.options)
  const lookup = (file) => files.get(norm(file))
  const host = {...base}
  host.readFile = (file) => lookup(file) ?? base.readFile(file)
  host.fileExists = (file) => lookup(file) !== undefined || base.fileExists(file)
  host.directoryExists = (dir) => {
    const d = norm(dir)
    if (virtualDirs.some((v) => d === v || d.startsWith(v + '/'))) return true
    return base.directoryExists ? base.directoryExists(dir) : false
  }
  host.getSourceFile = (file, languageVersion, onError, shouldCreate) => {
    const text = lookup(file)
    if (text !== undefined) return ts.createSourceFile(file, text, languageVersion, true)
    return base.getSourceFile(file, languageVersion, onError, shouldCreate)
  }
  return host
}

export function typecheck(engine, patch) {
  const ts = createRequire(path.resolve(engine, 'package.json'))('typescript')
  const cfg = path.join(patch.pluginDir, 'tsconfig.json')
  const parsed = ts.parseJsonConfigFileContent(ts.readConfigFile(cfg, ts.sys.readFile).config, ts.sys, path.dirname(cfg))
  const files = new Map([...patch.files].filter(([file]) => file.endsWith('.ts')).map(([file, source]) => [norm(file), source]))
  const host = virtualHost(ts, parsed, files, [norm(patch.targetDir)])
  const roots = [patch.indexPath, path.join(patch.targetDir, 'plugin.ts')]
  const program = ts.createProgram(roots, {...parsed.options, noEmit: true}, host)
  const errors = []
  for (const [file, source] of files) {
    const node = program.getSourceFile(file)
    if (!node) { errors.push(`Не найден виртуальный файл ${file}`); continue }
    if (node.text !== source) { errors.push(`Не проверена подстановка ${file}`); continue }
    if (file === norm(patch.indexPath) || file === norm(patch.messagingPath) || file.endsWith('plugin.ts')) {
      errors.push(...program.getSyntacticDiagnostics(node), ...program.getSemanticDiagnostics(node))
    }
  }
  if (errors.length) throw new Error(ts.formatDiagnostics(errors, host))
}

function backupPath(file) { return file + '.shiokaze-mesh-original' }

function install(engine, patch) {
  const patchedFiles = [patch.indexPath, patch.manifestPath, patch.messagingPath]
  const backupFiles = patchedFiles.map(backupPath)
  if (backupFiles.some((file) => fs.existsSync(file))) throw new Error('Резервные копии уже существуют: сначала restore')
  if (fs.existsSync(patch.targetDir)) throw new Error('Каталог src/discord-mesh уже существует; удалите его или выполните restore')
  for (const file of patchedFiles) fs.copyFileSync(file, backupPath(file), fs.constants.COPYFILE_EXCL)
  try {
    fs.mkdirSync(patch.targetDir, {recursive: true})
    for (const [file, content] of patch.files) {
      if (patchedFiles.includes(file)) continue
      fs.writeFileSync(file, content)
    }
    for (const file of patchedFiles) fs.writeFileSync(file, patch.files.get(file))
  } catch (error) {
    restore(engine, patch)
    throw error
  }
}

function restore(engine, patch) {
  let restored = false
  for (const file of [patch.indexPath, patch.manifestPath, patch.messagingPath]) {
    const backup = backupPath(file)
    if (fs.existsSync(backup)) {
      fs.copyFileSync(backup, file)
      fs.rmSync(backup)
      restored = true
    }
  }
  if (fs.existsSync(patch.targetDir)) fs.rmSync(patch.targetDir, {recursive: true, force: true})
  if (!restored) throw new Error('Не найдены резервные копии установленного Discord-мессенджера')
}

if (import.meta.main) {
  const [op, dir] = process.argv.slice(2)
  if (!dir || !['check', 'install', 'restore'].includes(op)) {
    console.error('Использование: node tools/discord-mesh-install.mjs check|install|restore <путь-к-Kazusa>')
    process.exit(1)
  }
  const engine = path.resolve(dir)
  try {
    if (op === 'restore') {
      // Для restore не требуется, чтобы index.ts был неизменённым: берём пути от движка.
      const patch = {
        pluginDir: path.resolve(engine, 'apps/kazusa/plugins/kazusa'),
        targetDir: path.resolve(engine, 'apps/kazusa/plugins/kazusa/src/discord-mesh'),
      }
      patch.indexPath = path.join(patch.pluginDir, 'src', 'index.ts')
      patch.manifestPath = path.join(patch.pluginDir, 'openclaw.plugin.json')
      patch.messagingPath = path.join(patch.pluginDir, 'src', 'messaging', 'messaging.ts')
      restore(engine, patch)
      console.log('Shiokaze Discord Mesh · restore OK')
    } else {
      const patch = generate(engine)
      typecheck(engine, patch)
      if (op === 'install') install(engine, patch)
      console.log(`Shiokaze Discord Mesh · ${op} OK · ${TOOL_NAMES.length} инструментов`)
    }
  } catch (error) {
    console.error(String(error?.message ?? error))
    process.exit(1)
  }
}
