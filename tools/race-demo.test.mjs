import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { buildRaceDemo, buildRaceDemoHtml, toBrowserCode } from "./build-race-demo.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HTML_PATH = join(ROOT, "race", "index.html");

test("demo: race/index.html exists and is up to date with its sources", () => {
  assert.ok(existsSync(HTML_PATH), "race/index.html must exist — run `node tools/build-race-demo.mjs`");
  const built = buildRaceDemoHtml();
  const onDisk = readFileSync(HTML_PATH, "utf8");
  assert.equal(onDisk, built, "race/index.html is stale — rebuild with `node tools/build-race-demo.mjs`");
  assert.equal(buildRaceDemo({ write: false, check: true }).upToDate, true);
});

test("demo: page is self-contained (no CDN, no external requests, no placeholders)", () => {
  const html = readFileSync(HTML_PATH, "utf8");
  assert.ok(html.length > 100_000, "page with embedded data and engine is expected to be substantial");
  assert.ok(!/<script[^>]+\bsrc\s*=/i.test(html), "no external scripts");
  assert.ok(!/<link[^>]+\bhref\s*=/i.test(html), "no external stylesheets/fonts");
  // The only http(s) string allowed is the SVG XML namespace identifier (not a request).
  const withoutXmlNamespaces = html.replace(/http:\/\/www\.w3\.org\/(?:2000\/svg|1999\/xlink)/g, "");
  assert.ok(!/https?:\/\//i.test(withoutXmlNamespaces), "no http(s) URLs inside the demo page");
  assert.ok(!/url\(\s*['"]?https?:/i.test(html), "no remote CSS url()");
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|navigator\.sendBeacon/.test(html), "the page makes no network requests");
  assert.ok(!/@import\s+/i.test(html), "no CSS @import");
  assert.ok(!/\/\*__[A-Z_]+__\*\//.test(html), "all template placeholders are replaced");
  assert.ok(!/^\s*export\s/m.test(html), "no ESM export keywords leaked into the inline script");
  assert.match(html, /<html lang="ru" data-theme="dark">/);
  for (const id of [
    "distanceChips", "surfaceChips", "seedInput", "seedDice", "lineupChips", "customPanel", "customGrid", "runBtn",
    "raceTitle", "clock", "clockTotal", "trackSvg", "toastLayer", "playBtn", "restartBtn", "seek", "speedBtns",
    "progressText", "statLeader", "statGap", "statFinish", "leaderboard", "feed", "protocolCard", "protocolHeadline",
    "podium", "protocolTable", "reactions", "trainChar", "trainAction", "trainTimes", "trainBtn", "trainResult", "themeToggle",
  ]) {
    assert.ok(html.includes(`id="${id}"`), `page has #${id}`);
  }
});

test("demo: embedded bundle is syntactically valid JavaScript and carries all data", () => {
  const html = readFileSync(HTML_PATH, "utf8");
  const scriptMatch = html.match(/<script>\s*([\s\S]*?)<\/script>\s*<\/body>/);
  assert.ok(scriptMatch, "inline script block found");
  const script = scriptMatch[1];
  // Compile only (do not execute): catches syntax errors in the assembled bundle.
  assert.doesNotThrow(() => new Function(script), "inline bundle compiles");
  // The bundle must contain all 26 characters with their voice lines and both engine entry points.
  const characters = JSON.parse(readFileSync(join(ROOT, "data", "characters.json"), "utf8"));
  for (const c of characters) {
    assert.ok(script.includes(`"${c.id}"`), `bundle mentions ${c.id}`);
  }
  for (const fn of ["function simulateRace", "function buildRaceStory", "function forecastTraining", "function applyTraining", "function buildGeometry", "function lanePoint"]) {
    assert.ok(script.includes(fn), `bundle includes ${fn}`);
  }
  for (const phrase of ["Вечеринка впереди", "Хиши Амазон", "Никогда не сдавайся"]) {
    assert.ok(script.includes(phrase), `bundle includes «${phrase}»`);
  }
  assert.ok(!script.includes("</script"), "no closing script tag inside the script");
});

test("demo: toBrowserCode strips exports and rejects Node/module-only syntax", () => {
  const sample = `
export const A = 1;
export function f() { return A; }
export async function g() { return 1; }
const x = 2;
`;
  const code = toBrowserCode(sample, "sample");
  assert.ok(!/^\s*export\s/m.test(code));
  assert.ok(code.includes("const A = 1;"));
  assert.ok(code.includes("function f()"));
  assert.doesNotThrow(() => new Function(code));

  assert.throws(() => toBrowserCode(`import { readFileSync } from "node:fs";\nexport const a = 1;`, "x"), /import statements/);
  assert.throws(() => toBrowserCode(`export default function f() {}`, "x"), /export default/);
  assert.throws(() => toBrowserCode(`const u = import.meta.url;`, "x"), /import\.meta/);
  assert.throws(() => toBrowserCode(`const fs = require("fs");`, "x"), /Node-only/);
  assert.throws(() => toBrowserCode(`const p = process.argv;`, "x"), /Node-only/);
  assert.throws(() => toBrowserCode(`export { a };`, "x"), /unsupported import\/export/);
});
