#!/usr/bin/env node
/**
 * Build the standalone race demo page race/index.html.
 *
 * Sources (single source of truth):
 *   race/src/template.html   — page markup with placeholders
 *   race/src/styles.css      — styles
 *   race/src/app.js          — browser UI logic
 *   race/voices.json         — lines of the 26 heroines, tribunes and announcer
 *   data/characters.json     — characters (read-only project data)
 *   data/skills.json         — skills (read-only project data)
 *   tools/race-core.mjs      — simulation core (pure ESM, inlined without `export`)
 *   tools/race-story.mjs     — story generator (pure ESM, inlined without `export`)
 *
 * The output is a single self-contained HTML file: no CDN, no external fonts,
 * no network requests, works from file://.
 *
 * Usage:
 *   node tools/build-race-demo.mjs          # write race/index.html
 *   node tools/build-race-demo.mjs --check  # verify race/index.html is up to date
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = join(ROOT, "race", "index.html");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

/**
 * Convert a pure ESM module (race-core.mjs / race-story.mjs) into a plain script body
 * that can be inlined into an IIFE: top-level `export ` keywords are removed, while
 * any Node-only or module-only syntax is rejected loudly.
 */
export function toBrowserCode(source, name = "module") {
  if (/^\s*import\s/m.test(source)) throw new Error(`${name}: import statements are not allowed in browser-inlined modules`);
  if (/^\s*export\s+default\b/m.test(source)) throw new Error(`${name}: export default is not supported`);
  const code = source.replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)/gm, "");
  if (/^\s*(?:export|import)\s/m.test(code)) throw new Error(`${name}: unsupported import/export remains after stripping`);
  if (/\bimport\.meta\b/.test(code)) throw new Error(`${name}: import.meta is not available in the browser bundle`);
  if (/\brequire\s*\(/.test(code) || /\bprocess\./.test(code) || /\b__dirname\b/.test(code) || /\bBuffer\b/.test(code)) {
    throw new Error(`${name}: Node-only globals are not allowed in browser-inlined modules`);
  }
  return code.trim();
}

function escapeJsonForScript(json) {
  return json
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/** Build the complete race/index.html text (deterministic: no timestamps). */
export function buildRaceDemoHtml() {
  const template = read("race/src/template.html").replace("<!--cup-->",read("race/src/season.html"));
  const styles = read("race/src/styles.css").trim();
  const appCode = read("race/src/app.js").replace("/*cup-ui*/",read("race/src/season-ui.js")).trim();
  const coreCode = toBrowserCode(read("tools/race-core.mjs"), "tools/race-core.mjs");
  const storyCode = toBrowserCode(read("tools/race-story.mjs"), "tools/race-story.mjs");
  const data = {
    characters: JSON.parse(read("data/characters.json")),
    skills: JSON.parse(read("data/skills.json")),
    voices: JSON.parse(read("race/voices.json")),
  };

  const parts = {
    "/*__DATA__*/": escapeJsonForScript(JSON.stringify(data)),
    "/*__CORE__*/": coreCode+"\n"+toBrowserCode(read("tools/season.mjs")),
    "/*__STORY__*/": storyCode,
    "/*__APP__*/": appCode,
  };

  let html = template.replace(/\/\*__STYLES__\*\//, () => styles);
  for (const [placeholder, code] of Object.entries(parts)) {
    if (!html.includes(placeholder)) throw new Error(`Template placeholder ${placeholder} is missing`);
    if (/<\/script/i.test(code)) throw new Error(`Inlined code for ${placeholder} contains a closing script tag`);
    html = html.replace(placeholder, () => code);
  }
  const leftover = html.match(/\/\*__[A-Z_]+__\*\//);
  if (leftover) throw new Error(`Unreplaced template placeholder: ${leftover[0]}`);
  return html;
}

/** Build and optionally write/check race/index.html. */
export function buildRaceDemo({ write = true, check = false } = {}) {
  const html = buildRaceDemoHtml();
  const previous = existsSync(OUTPUT) ? readFileSync(OUTPUT, "utf8") : null;
  const upToDate = previous === html;
  if (write && !check && !upToDate) writeFileSync(OUTPUT, html, "utf8");
  return { ok: upToDate, html, upToDate, bytes: Buffer.byteLength(html, "utf8") };
}

function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  try {
    if (check) {
      const { upToDate, bytes } = buildRaceDemo({ write: false, check: true });
      if (upToDate) {
        console.log(`race/index.html актуален (${bytes} байт).`);
      } else {
        console.error("race/index.html устарел. Пересоберите: node tools/build-race-demo.mjs");
        process.exitCode = 1;
      }
      return;
    }
    const before = existsSync(OUTPUT) ? readFileSync(OUTPUT, "utf8") : null;
    const { upToDate, bytes } = buildRaceDemo({ write: true });
    const rel = relative(ROOT, OUTPUT).replace(/\\/g, "/");
    console.log(upToDate && before !== null
      ? `${rel} уже актуален (${bytes} байт).`
      : `${rel} собран: ${bytes} байт, ${before === null ? "новый файл" : "обновлён"}.`);
  } catch (error) {
    console.error(`Ошибка сборки: ${error.message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
