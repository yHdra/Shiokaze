#!/usr/bin/env node
/**
 * Shiokaze race CLI — extended prototype with telemetry, story and training forecast.
 * (tools/race-sim.mjs remains the untouched baseline prototype.)
 *
 * Usage:
 *   node tools/race-cli.mjs race [--distance 1600] [--surface turf|dirt] [--seed 42]
 *                               [--mood normal] [--ids id1,id2] [--all]
 *                               [--no-story] [--telemetry] [--json] [--payload [--highlights 14]]
 *   node tools/race-cli.mjs demo
 *   node tools/race-cli.mjs train --id special_week --action speed --times 3 [--distance 1600] [--surface turf] [--seed 42] [--samples 5]
 *   node tools/race-cli.mjs list
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  STYLE_LABELS,
  SURFACE_LABELS,
  TRAINING_LABELS,
  RACE_DISTANCES,
  forecastTraining,
  getSkillChance,
  simulateRace,
  statGrade,
} from "./race-core.mjs";
import {
  buildRaceEventPayload,
  buildRaceStory,
  formatProtocolText,
  formatRaceReport,
} from "./race-story.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (...parts) => JSON.parse(readFileSync(join(ROOT, ...parts), "utf8"));
const DATA = {
  characters: readJson("data", "characters.json"),
  skills: readJson("data", "skills.json"),
  voices: readJson("race", "voices.json"),
};
const CORE_IDS = DATA.characters.filter((c) => c.group === "core").map((c) => c.id);
const ALL_IDS = DATA.characters.map((c) => c.id);

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        out[key] = true;
      } else {
        out[key] = next;
        i += 1;
      }
    } else {
      out._.push(a);
    }
  }
  return out;
}

function parseRaceOptions(args, { allowAll = true } = {}) {
  let ids;
  if (Array.isArray(args.ids)) ids = CORE_IDS;
  else if (typeof args.ids === "string") ids = args.ids.split(",").map((s) => s.trim()).filter(Boolean);
  else if (args.all && allowAll) ids = ALL_IDS;
  const distance = args.distance !== undefined ? Number(args.distance) : 1600;
  const surface = args.surface ?? "turf";
  const seed = args.seed !== undefined ? Number(args.seed) : 42;
  const mood = args.mood ?? "normal";
  if (!Number.isFinite(distance) || distance <= 0) throw new Error(`Некорректная дистанция: ${args.distance}`);
  if (!(surface in SURFACE_LABELS)) throw new Error(`Неизвестное покрытие: ${surface} (turf|dirt)`);
  if (!Number.isFinite(seed)) throw new Error(`Некорректный seed: ${args.seed}`);
  return { ...(ids ? { ids } : {}), distance, surface, seed, mood };
}

function printTelemetry(result) {
  const t = result.telemetry;
  if (!t) {
    console.log("Телеметрия не записана.");
    return;
  }
  console.log("Телеметрия:");
  console.log(`  тиков: ${t.ticks}, dt: ${t.dt} с, длительность: ${t.duration.toFixed(2)} с, событий: ${t.events.length}`);
  const counts = {};
  for (const e of t.events) counts[e.type] = (counts[e.type] ?? 0) + 1;
  console.log(`  события: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(", ")}`);
  console.log("  ключевые события:");
  for (const e of t.events) {
    if (e.type === "skill") {
      console.log(`    [${e.t.toFixed(2)}] навык: ${e.runnerId} — «${e.name}» (${e.skillType}) на ${e.at} м`);
    } else if (e.type === "landmark") {
      console.log(`    [${e.t.toFixed(2)}] отметка: ${e.key} (${e.dist} м), впереди ${e.runnerId}`);
    } else if (e.type === "lead_change") {
      console.log(`    [${e.t.toFixed(2)}] смена лидера: ${e.by} (обошла ${e.over}) на ${e.dist} м`);
    } else if (e.type === "finish") {
      console.log(`    [${e.t.toFixed(2)}] финиш: ${e.place} место — ${e.runnerId} (${e.timeText})`);
    } else if (e.type === "energy_low" || e.type === "energy_empty") {
      console.log(`    [${e.t.toFixed(2)}] ${e.type === "energy_low" ? "энергия < 25%" : "энергия на нуле"}: ${e.runnerId} (${e.dist} м)`);
    }
  }
}

function cmdRace(args) {
  const options = parseRaceOptions(args);
  const result = simulateRace(options, DATA);
  const story = buildRaceStory(result, DATA);
  if (args.json) {
    console.log(JSON.stringify({ result, story }, null, 2));
    return;
  }
  if (args.payload) {
    // Compact event payload for Kazusa (no telemetry arrays, curated highlights).
    const payload = buildRaceEventPayload(result, story, {
      highlights: args.highlights !== undefined ? Number(args.highlights) : 14,
    });
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  if (args.telemetry) {
    printTelemetry(result);
    console.log("");
  }
  if (args["no-story"]) {
    console.log(formatProtocolText(story, result.race));
    return;
  }
  console.log(formatRaceReport(story, result.race));
}

function printForecast(fc, indent = "") {
  const name = DATA.characters.find((c) => c.id === fc.characterId)?.name_ru ?? fc.characterId;
  const actionLabel = TRAINING_LABELS[fc.action] ?? fc.action;
  console.log(`${indent}Тренировка: ${name} (${fc.characterId}) — ${actionLabel} (${fc.action}) × ${fc.times}`);
  if (fc.action === "rest") {
    console.log(`${indent}  Отдых в прототипе не меняет статы (заглушка).`);
  } else {
    for (const line of fc.log) {
      console.log(`${indent}  #${line.session}: ${line.stat} +${line.gain} → ${line.value}`);
    }
  }
  const stat = Object.keys(fc.gained).find((k) => fc.gained[k] !== 0);
  if (stat) {
    console.log(`${indent}  Итог: ${stat} ${fc.before[stat]} (${fc.beforeGrades[stat]}) → ${fc.after[stat]} (${fc.afterGrades[stat]})`);
  } else {
    console.log(`${indent}  Итог: статы не изменились.`);
  }
  const lineupNames = fc.lineup.map((id) => DATA.characters.find((c) => c.id === id)?.name_ru ?? id).join(", ");
  console.log(
    `${indent}  Прогноз: ${fc.samples} заездов, ${fc.distance} м, ${SURFACE_LABELS[fc.surface]}, seed ${fc.seed}..${fc.seed + fc.samples - 1}; состав: ${lineupNames}`,
  );
  const arrow = (a, b, lowerIsBetter = false) => {
    if (a === b) return "=";
    const better = lowerIsBetter ? b < a : b > a;
    return better ? "лучше" : "хуже";
  };
  console.log(`${indent}    победы: ${fc.baseline.wins}/${fc.samples} → ${fc.forecast.wins}/${fc.samples} (${arrow(fc.baseline.wins, fc.forecast.wins)})`);
  console.log(`${indent}    подиумы: ${fc.baseline.podiums}/${fc.samples} → ${fc.forecast.podiums}/${fc.samples} (${arrow(fc.baseline.podiums, fc.forecast.podiums)})`);
  console.log(`${indent}    среднее место: ${fc.baseline.avgPlace} → ${fc.forecast.avgPlace} (${arrow(fc.baseline.avgPlace, fc.forecast.avgPlace, true)})`);
  console.log(`${indent}    лучшее время: ${fc.baseline.bestTimeText} → ${fc.forecast.bestTimeText} (${arrow(fc.baseline.bestTime, fc.forecast.bestTime, true)})`);
}

function cmdTrain(args) {
  const id = typeof args.id === "string" ? args.id : "special_week";
  const action = typeof args.action === "string" ? args.action : "speed";
  const times = args.times !== undefined ? Number(args.times) : 1;
  const samples = args.samples !== undefined ? Number(args.samples) : 5;
  const options = parseRaceOptions({ ...args, ids: Array.isArray(args.ids) ? CORE_IDS : args.ids, all: false });
  if (args.ids === undefined || args.ids === true) delete options.ids;
  const fc = forecastTraining({
    characterId: id, action, times, samples,
    distance: options.distance, surface: options.surface, seed: options.seed, mood: options.mood,
    ...(options.ids ? { ids: options.ids } : {}),
  }, DATA);
  printForecast(fc);
}

function cmdDemo() {
  const result = simulateRace({ distance: 1600, surface: "turf", seed: 42 }, DATA);
  const story = buildRaceStory(result, DATA);
  console.log("=== Воскресная миля 1600 м, трава, стартовая восьмёрка, seed=42 ===");
  console.log(formatRaceReport(story, result.race));
  console.log("");
  console.log("=== Тренировка и прогноз: Спешл Уик, 3 сессии скорости ===");
  const fc = forecastTraining({ characterId: "special_week", action: "speed", times: 3, distance: 1600, surface: "turf", seed: 42, samples: 5 }, DATA);
  printForecast(fc);
}

function cmdList() {
  console.log("Дистанции: " + RACE_DISTANCES.join(", ") + " м");
  for (const [index, c] of DATA.characters.entries()) {
    const unique = DATA.skills.find((s) => s.id === c.uniqueSkill);
    const chance = Math.round(getSkillChance(unique, c.baseStats.wisdom) * 100);
    const stats = Object.entries(c.baseStats).map(([k, v]) => `${k[0]}${v}${statGrade(v)}`).join(" ");
    console.log(
      `${String(index + 1).padStart(2, "0")}  ${c.name_ru.padEnd(18)} ${c.id.padEnd(18)} ${c.group.padEnd(9)} ${c.dorm.padEnd(5)} `
      + `${c.style.padEnd(7)} ${String(chance).padStart(2)}%  ${stats}  ${unique.name}`,
    );
  }
  console.log("");
  console.log("Стили: " + Object.entries(STYLE_LABELS).map(([k, v]) => `${k} — ${v}`).join("; "));
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] ?? "help";
  try {
    if (cmd === "race") return cmdRace(args);
    if (cmd === "train") return cmdTrain(args);
    if (cmd === "demo") return cmdDemo();
    if (cmd === "list") return cmdList();
    console.log("Команды:");
    console.log("  node tools/race-cli.mjs race --distance 1600 --surface turf --seed 42 [--ids id1,id2 | --all] [--no-story] [--telemetry] [--json] [--payload]");
    console.log("  node tools/race-cli.mjs demo");
    console.log("  node tools/race-cli.mjs train --id special_week --action speed --times 3 [--distance 1600] [--surface turf] [--seed 42]");
    console.log("  node tools/race-cli.mjs list");
    console.log("");
    console.log("Демо-страница: откройте race/index.html (или пересоберите: node tools/build-race-demo.mjs).");
  } catch (error) {
    console.error(`Ошибка: ${error.message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
