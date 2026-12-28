import fs from 'node:fs'
import path from 'node:path'
import {root} from './trainers.mjs'

const read=f=>fs.readFileSync(f,'utf8')
const patch=[
  ['import type { JournalKind }', 'import { useSources } from "@/lib/source/provider";\nimport { sceneHighlights } from "./scene-highlights";\nimport type { JournalKind }'],
  ['  const filters = useMemo(\n    () => ({ actors, kinds, enabled: !emptyWatchlist }),\n    [actors, kinds, emptyWatchlist],',
   '  const lens = useSources();\n  const scenes = preset === "highlights" && lens.watching && lens.resolved.observe === "live";\n  const filters = useMemo(\n    () => ({ actors, kinds: scenes ? [...kinds, "message.sent" as const] : kinds, enabled: !emptyWatchlist }),\n    [actors, kinds, emptyWatchlist, scenes],'],
  ['  const filtered = useMemo(', '  const visibleEvents = useMemo(() => scenes ? sceneHighlights(unpaused) : unpaused, [scenes, unpaused]);\n  const filtered = useMemo('],
  ['? unpaused.filter((event) => matchesEventQuery(event, query, names))\n        : unpaused,\n    [unpaused, query, names]', '? visibleEvents.filter((event) => matchesEventQuery(event, query, names))\n        : visibleEvents,\n    [visibleEvents, query, names]']
]
export function install(engine){
  const dir=path.resolve(engine,'apps/web/features/timeline')
  const target=path.join(dir,'timeline-stage.tsx')
  const out=path.join(dir,'scene-highlights.ts')
  const helper=read(path.join(root,'tools/campus/scene-highlights.ts'))
  let body=read(target).replaceAll('\r\n','\n')
  if(patch.every(([,value])=>body.includes(value))&&read(out)===helper)return
  for(const [old,value] of patch){
    if(body.split(old).length!==2)throw Error('Несовместимая хронология Kazusa')
    body=body.replace(old,value)
  }
  if(fs.existsSync(out)&&read(out)!==helper)throw Error('Изменён файл '+out)
  if(!fs.existsSync(out))fs.writeFileSync(out,helper,{flag:'wx'})
  fs.writeFileSync(target+'.tmp',body,{flag:'wx'})
  fs.renameSync(target+'.tmp',target)
}
if(import.meta.main)install(process.argv[2])
