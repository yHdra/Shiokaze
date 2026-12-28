#!/usr/bin/env node
// check-map.mjs — проверка карты академии Трэйсен (мир Shiokaze 0.4).
// Запуск из корня проекта: node tools/check-map.mjs
// Не трогает tools/race-* и ничего не пишет на диск.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORLD = path.join(ROOT, 'world', 'shiokaze');
const CONCEPTS = path.join(WORLD, 'shared', 'wiki', 'concepts');
const PKG = path.join(WORLD, 'package.json');
const CHARACTERS = path.join(ROOT, 'data', 'characters.json');

const MANDATORY = [
  'tracen', 'ritto', 'miho', 'yard', 'hall', 'classroom', 'library', 'cafeteria',
  'infirmary', 'track', 'racecourse', 'studio', 'pool', 'gym', 'student_council',
  'spica_room', 'rigil_room', 'club_rooms', 'gate', 'shop',
];
const DEFAULT_EIGHT = [
  'special_week', 'silence_suzuka', 'oguri_cap', 'tamamo_cross',
  'daitaku_helios', 'daiichi_ruby', 'tm_opera_o', 'meisho_doto',
];
const RITTO_FIRST = ['special_week', 'silence_suzuka', 'oguri_cap', 'tamamo_cross'];
const MIHO_FIRST = ['daitaku_helios', 'daiichi_ruby', 'tm_opera_o', 'meisho_doto'];
const MIN_PAGES = 22;
const OVERVIEW_ID = 'tracen';

const errors = [];
const warnings = [];
const ok = [];
const fail = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);

// ---------- YAML frontmatter (минимальный парсер под формат карты) ----------

function parseScalar(raw, key, file) {
  const val = raw.trim();
  if (val === 'true') return true;
  if (val === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(val)) return Number(val);
  if (val.startsWith('"')) {
    try {
      return JSON.parse(val);
    } catch {
      throw new Error(`${file}: ключ "${key}" — некорректная строка в кавычках: ${val}`);
    }
  }
  if (val.startsWith('[') || val.startsWith('{')) {
    try {
      return JSON.parse(val);
    } catch {
      if (val.startsWith('[') && val.endsWith(']')) {
        // YAML flow-последовательность без кавычек (aliases)
        return val.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean);
      }
      throw new Error(`${file}: ключ "${key}" — некорректный JSON-массив/объект: ${val.slice(0, 80)}`);
    }
  }
  return val;
}

function parsePage(file) {
  const text = fs.readFileSync(file, 'utf8');
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!m) throw new Error(`${file}: нет YAML frontmatter`);
  const data = {};
  for (const rawLine of m[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf(':');
    if (idx < 0) throw new Error(`${file}: строка frontmatter без ":" — ${rawLine}`);
    const key = line.slice(0, idx).trim();
    if (key in data) throw new Error(`${file}: ключ "${key}" повторяется`);
    data[key] = parseScalar(line.slice(idx + 1), key, file);
  }
  return { data, body: text.slice(m[0].length), text };
}

// ---------- 1. Чтение страниц ----------

const files = fs.existsSync(CONCEPTS)
  ? fs.readdirSync(CONCEPTS).filter((f) => f.endsWith('.md')).sort()
  : [];
if (!files.length) fail(`не найдено concept-страниц в ${CONCEPTS}`);

const pages = new Map();
const pagesWithBadYaml = [];
for (const f of files) {
  const slug = f.replace(/\.md$/, '');
  try {
    pages.set(slug, parsePage(path.join(CONCEPTS, f)));
  } catch (e) {
    pagesWithBadYaml.push(`${f}: ${e.message}`);
  }
}

if (pagesWithBadYaml.length) {
  for (const e of pagesWithBadYaml) fail(`YAML: ${e}`);
} else if (pages.size) {
  ok.push(`YAML frontmatter парсится: ${pages.size} страниц(ы)`);
}

const allIds = new Set(pages.keys());

// ---------- 2. Обязательные ID и минимальный объём ----------

const missing = MANDATORY.filter((id) => !pages.has(id));
if (missing.length) fail(`нет обязательных ID: ${missing.join(', ')}`);
else ok.push(`все 20 обязательных ID на месте`);

if (pages.size < MIN_PAGES) fail(`страниц ${pages.size}, нужно минимум ${MIN_PAGES}`);
else ok.push(`страниц всего: ${pages.size} (минимум ${MIN_PAGES})`);

// ---------- 3. Разбор и проверка страниц ----------

const places = new Map(); // id -> { data, body, name, summary }
const edges = []; // { a, b, minutes, declaredOn }
const edgeKeys = new Map();
const snakes = /^[a-z][a-z0-9_]*$/;

for (const [id, page] of pages) {
  const { data, body, text } = page;
  if (id === OVERVIEW_ID) {
    if (data.group !== true) fail(`${id}: ожидается group: true`);
    if (!data.known || typeof data.known !== 'object' || data.known.everyone !== 'knows') {
      fail(`${id}: ожидается known: {"everyone":"knows"}`);
    }
    if (typeof data.name !== 'string' || !data.name.trim()) fail(`${id}: нет name`);
    if (typeof data.summary !== 'string' || !/круглосуточно|\d{1,2}:\d{2}/.test(data.summary)) {
      fail(`${id}: summary должен содержать часы работы`);
    }
    if ('place_id' in data) warn(`${id}: обзорная страница-группа, place_id не нужен`);
    if (Array.isArray(data.connections) && data.connections.length) {
      fail(`${id}: обзорная страница не должна объявлять рёбра`);
    }
    continue;
  }

  if (!snakes.test(id)) fail(`${id}: ID не snake_case`);
  if (data.place_id !== id) fail(`${id}: place_id "${data.place_id}" не совпадает с именем файла`);
  if (typeof data.name !== 'string' || !data.name.trim()) fail(`${id}: нет name`);
  if (typeof data.summary !== 'string' || !data.summary.trim()) fail(`${id}: нет summary`);
  else if (!/круглосуточно|\d{1,2}:\d{2}/.test(data.summary)) fail(`${id}: в summary нет часов работы`);
  if (typeof data.entry_minutes !== 'number' || !(data.entry_minutes >= 0)) {
    fail(`${id}: entry_minutes должен быть числом >= 0`);
  }
  if ('aliases' in data && !Array.isArray(data.aliases)) fail(`${id}: aliases должен быть массивом`);
  if ('connections' in data && !Array.isArray(data.connections)) fail(`${id}: connections должен быть массивом`);

  const conns = Array.isArray(data.connections) ? data.connections : [];
  for (const c of conns) {
    if (!c || typeof c !== 'object') { fail(`${id}: соединение не объект`); continue; }
    if (typeof c.to !== 'string' || !c.to) { fail(`${id}: соединение без to`); continue; }
    if (!Array.isArray(c.ways) || !c.ways.length) { fail(`${id} -> ${c.to}: нет ways`); continue; }
    for (const w of c.ways) {
      if (!w || w.by !== 'walk') fail(`${id} -> ${c.to}: допустим только by: walk`);
      if (typeof w.minutes !== 'number' || !(w.minutes > 0)) fail(`${id} -> ${c.to}: minutes должно быть > 0`);
      else if (w.minutes > 12) warn(`${id} -> ${c.to}: ${w.minutes} мин — длинновато для кампуса`);
    }
    if (c.to === id) { fail(`${id}: self-loop`); continue; }
    const key = [id, c.to].sort().join('~');
    if (edgeKeys.has(key)) {
      fail(`дубль ребра ${id} <-> ${c.to} (уже объявлено на ${edgeKeys.get(key)})`);
    } else {
      edgeKeys.set(key, id);
      edges.push({ a: id, b: c.to, minutes: c.ways[0].minutes, declaredOn: id });
    }
  }
  places.set(id, { data, body, name: data.name, summary: data.summary });
}

// Существование целей рёбер
for (const e of edges) {
  if (!pages.has(e.b)) fail(`ребро ${e.a} -> ${e.b}: целевой страницы ${e.b} не существует`);
}
if (!errors.some((e) => e.startsWith('дубль ребра') || e.startsWith('self-loop'))) {
  ok.push(`рёбра объявлены без дублей и self-loop: ${edges.length}`);
}
const dupIds = new Set();
const namesSeen = new Map();
for (const [id, p] of places) {
  if (namesSeen.has(p.name)) dupIds.add(p.name);
  namesSeen.set(p.name, id);
}
if (dupIds.size) fail(`повторяются названия мест: ${[...dupIds].join(', ')}`);

// ---------- 4. Ссылки [[id]] ----------

let linkCount = 0;
const inbound = new Map([...allIds].map((id) => [id, 0]));
for (const [id, page] of pages) {
  const refs = [...page.text.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)].map((m) => m[1].trim());
  for (const r of refs) {
    linkCount += 1;
    if (!allIds.has(r)) fail(`${id}: ссылка [[${r}]] ведёт в никуда`);
    else inbound.set(r, (inbound.get(r) || 0) + 1);
  }
  if (id !== OVERVIEW_ID && !refs.length) warn(`${id}: нет ни одной ссылки [[...]]`);
}
if (!errors.some((e) => e.includes('ведёт в никуда'))) ok.push(`ссылки [[id]] ведут на существующие страницы: ${linkCount}`);
const orphans = [...places.keys()].filter((id) => (inbound.get(id) || 0) === 0);
if (orphans.length) fail(`на страницы никто не ссылается: ${orphans.join(', ')}`);

// ---------- 5. Запрещённые слова и написание ----------

const banned = [
  { re: /\bcape\b/i, label: 'cape' },
  { re: /\bbay\b/i, label: 'bay' },
  { re: /Хиси/i, label: 'Хиси (нужно «Хиши»)' },
  { re: /Шиоказе/i, label: 'Шиоказе в concept-странице' },
  { re: /примор/i, label: 'примор…' },
  { re: /бухт/i, label: 'бухт…' },
  { re: /маяк|маяч/i, label: 'маяк…' },
  { re: /(?<![а-яё])мыс(?![а-яё])/iu, label: 'мыс' },
];
for (const [id, page] of pages) {
  for (const b of banned) {
    if (b.re.test(page.text)) fail(`${id}: запрещённое слово/написание — ${b.label}`);
  }
}
if (!errors.some((e) => e.includes('запрещённое'))) ok.push('в concept-страницах нет запрещённых слов и написаний');
if (!pages.has('tracen') || !/Хиши Амазон/.test(fs.readFileSync(path.join(CONCEPTS, 'tracen.md'), 'utf8') + fs.readFileSync(path.join(CONCEPTS, 'miho.md'), 'utf8'))) {
  warn('не найдено упоминание «Хиши Амазон» на tracen/miho');
}

// ---------- 6. Граф: связность, маршруты ----------

const adj = new Map([...places.keys()].map((id) => [id, []]));
for (const e of edges) {
  adj.get(e.a)?.push({ to: e.b, minutes: e.minutes });
  adj.get(e.b)?.push({ to: e.a, minutes: e.minutes });
}
function dijkstra(start) {
  const dist = new Map([...places.keys()].map((id) => [id, Infinity]));
  const prev = new Map();
  dist.set(start, 0);
  const seen = new Set();
  while (true) {
    let u = null;
    let best = Infinity;
    for (const [id, d] of dist) if (!seen.has(id) && d < best) { best = d; u = id; }
    if (u === null) break;
    seen.add(u);
    for (const { to, minutes } of adj.get(u) || []) {
      if (dist.get(u) + minutes < dist.get(to)) {
        dist.set(to, dist.get(u) + minutes);
        prev.set(to, u);
      }
    }
  }
  return { dist, prev };
}
function route(prev, from, to) {
  const out = [];
  let cur = to;
  while (cur && cur !== from) { out.unshift(cur); cur = prev.get(cur); }
  return [from, ...out];
}
const start = places.has('yard') ? 'yard' : [...places.keys()][0];
const { dist, prev } = dijkstra(start);
const unreachable = [...places.keys()].filter((id) => !Number.isFinite(dist.get(id)));
if (unreachable.length) fail(`граф несвязный, недостижимы из ${start}: ${unreachable.join(', ')}`);
else ok.push(`граф связный: все ${places.size} мест достижимы из ${start}`);
if (places.size >= 2 && edges.length < places.size - 1) fail(`рёбер ${edges.length} меньше, чем нужно для связности`);

function distFrom(a, b) {
  if (!places.has(a) || !places.has(b)) return null;
  const r = dijkstra(a);
  return r.dist.get(b);
}
const checks = [
  ['ritto', 'yard'], ['miho', 'yard'], ['ritto', 'track'], ['miho', 'track'],
  ['ritto', 'cafeteria'], ['miho', 'hall'], ['yard', 'hall'], ['yard', 'track'],
  ['yard', 'cafeteria'], ['yard', 'gym'], ['yard', 'pool'], ['yard', 'studio'],
  ['yard', 'club_rooms'], ['yard', 'racecourse'], ['ritto', 'racecourse'], ['miho', 'racecourse'],
  ['yard', 'gate'], ['yard', 'shop'], ['yard', 'student_council'],
];
for (const [a, b] of checks) {
  const d = distFrom(a, b);
  if (d === null) fail(`нет маршрута ${a} -> ${b}`);
}
const maxYard = Math.max(...[...places.keys()].map((id) => dist.get(id)));
if (dist.get('racecourse') > 12) fail(`двор -> ипподром ${dist.get('racecourse')} мин (> 12)`);
if (distFrom('ritto', 'track') > 12) fail(`ритто -> трек ${distFrom('ritto', 'track')} мин (> 12)`);
const trackD = distFrom('ritto', 'track');
const cafeD = distFrom('ritto', 'cafeteria');
const hallD = distFrom('miho', 'hall');
if (!errors.some((e) => e.startsWith('двор ->') || e.includes('ритто ->') || e.startsWith('нет маршрута'))) {
  ok.push(`маршруты реалистичны: Ритто→трек ${trackD}, Ритто→столовая ${cafeD}, Михо→холл ${hallD}, двор→ипподром ${dist.get('racecourse')}, макс. от двора ${maxYard} мин`);
}

// ---------- 7. package.json ----------

let pkg = null;
try {
  pkg = JSON.parse(fs.readFileSync(PKG, 'utf8'));
  ok.push('package.json — валидный JSON');
  const k = pkg.kazusa || {};
  if (pkg.displayName !== 'Шиоказе · За последним поворотом') fail('package.json: displayName');
  if (pkg.version !== '0.4.0') fail(`package.json: version ${pkg.version}, нужно 0.4.0`);
  if (typeof pkg.description !== 'string' || !/тр[эе]йсен/i.test(pkg.description)) fail('package.json: description без Трэйсен');
  if (!/26|двадцать шесть/i.test(pkg.description)) fail('package.json: description без 26 героинь');
  if (k.language !== 'ru') fail('package.json: kazusa.language !== "ru"');
  const dc = k.defaultCharacters;
  if (!Array.isArray(dc) || dc.length !== 8 || JSON.stringify([...dc].sort()) !== JSON.stringify([...DEFAULT_EIGHT].sort())) {
    fail(`package.json: defaultCharacters не совпадает со стартовой восьмёркой: ${JSON.stringify(dc)}`);
  } else ok.push('defaultCharacters — ровно стартовая восьмёрка (8)');
  if (k.cover !== 'cover.png') fail('package.json: cover !== "cover.png"');
  if (!fs.existsSync(path.join(WORLD, String(k.cover || '')))) fail('package.json: файл обложки не найден');
  const c = k.config || {};
  if (!c.user || c.user.id !== 'user:player' || c.user.name !== 'Наблюдатель') fail('package.json: config.user');
  if (!c.world || !c.world.title || !c.world.summary) fail('package.json: config.world.title/summary');
  if (pkg.name !== 'shiokaze-beyond-the-bend') warn(`package.json: name = ${pkg.name}`);
  if (/примор|бухт/i.test(`${pkg.description} ${c.world?.summary || ''}`)) fail('package.json: старое морское описание');
} catch (e) {
  if (!pkg) fail(`package.json не парсится: ${e.message}`);
}

// ---------- 8. Сверка с data/characters.json ----------

try {
  const chars = JSON.parse(fs.readFileSync(CHARACTERS, 'utf8'));
  if (!Array.isArray(chars) || chars.length !== 26) fail(`data/characters.json: ожидается 26 героинь, найдено ${chars?.length}`);
  const ids = new Set(chars.map((ch) => ch.id));
  for (const id of DEFAULT_EIGHT) if (!ids.has(id)) fail(`data/characters.json: нет ${id}`);
  const byDorm = new Map();
  for (const ch of chars) {
    if (!byDorm.has(ch.dorm)) byDorm.set(ch.dorm, []);
    byDorm.get(ch.dorm).push(ch.id);
  }
  const dormKeys = [...byDorm.keys()];
  const rittoKey = chars.find((ch) => ch.id === 'special_week')?.dorm;
  const mihoKey = chars.find((ch) => ch.id === 'daitaku_helios')?.dorm;
  if (rittoKey === mihoKey) fail('data/characters.json: стартовая восьмёрка не делится на два общежития');
  for (const id of RITTO_FIRST) if (chars.find((ch) => ch.id === id)?.dorm !== rittoKey) fail(`data/characters.json: ${id} должен жить в Ритто (первый код)`);
  for (const id of MIHO_FIRST) if (chars.find((ch) => ch.id === id)?.dorm !== mihoKey) fail(`data/characters.json: ${id} должен жить в Михо (второй код)`);
  const rittoAll = byDorm.get(rittoKey) || [];
  const mihoAll = byDorm.get(mihoKey) || [];
  ok.push(`data/characters.json: 26 героинь; Ритто ${rittoAll.length}, Михо ${mihoAll.length}; стартовая восьмёрка 4+4; распределение ${dormKeys.length} кодов общежитий`);
  if (rittoAll.length + mihoAll.length !== 26) warn('в data/characters.json есть третий код общежития');
} catch (e) {
  fail(`data/characters.json не читается: ${e.message}`);
}

// ---------- Итог ----------

const pad = (s, n) => String(s).padEnd(n);
console.log('=== check-map.mjs · карта академии Трэйсен (Shiokaze 0.4) ===');
console.log(`Страниц: ${pages.size} | мест: ${places.size} | рёбер: ${edges.length} | обязательных ID: ${MANDATORY.length - missing.length}/${MANDATORY.length}`);
console.log('\nМаршруты (минуты, пешком):');
for (const [a, b] of checks) {
  const d = distFrom(a, b);
  const r = dijkstra(a);
  console.log(`  ${pad(a, 18)} -> ${pad(b, 16)} ${pad(d, 3)}  [${route(r.prev, a, b).join(' -> ')}]`);
}
console.log('\nРёбра по страницам-источникам:');
const byPage = new Map();
for (const e of edges) {
  if (!byPage.has(e.declaredOn)) byPage.set(e.declaredOn, []);
  byPage.get(e.declaredOn).push(`${e.b} (${e.minutes})`);
}
for (const [p, list] of byPage) console.log(`  ${pad(p, 20)} ${list.join(', ')}`);

if (ok.length) {
  console.log('\nПройдено:');
  for (const s of ok) console.log(`  [OK] ${s}`);
}
if (warnings.length) {
  console.log('\nПредупреждения:');
  for (const s of warnings) console.log(`  [WARN] ${s}`);
}
if (errors.length) {
  console.log('\nОшибки:');
  for (const s of errors) console.log(`  [FAIL] ${s}`);
  console.log(`\nИТОГ: ПРОВАЛ — ${errors.length} ошибк(и)`);
  process.exit(1);
}
console.log(`\nИТОГ: PASS — ${pages.size} страниц, ${places.size} мест, ${edges.length} рёбер, ошибок нет`);
