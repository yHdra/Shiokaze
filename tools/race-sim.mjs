#!/usr/bin/env node
/**
 * Shiokaze race prototype.
 *
 * Deterministic, LLM-free simulation of a Uma Musume-like race:
 * stats + aptitudes + running style + mood + skills + seeded RNG.
 *
 * Usage:
 *   node tools/race-sim.mjs list
 *   node tools/race-sim.mjs race [--distance 1600] [--surface turf] [--seed 42] [--ids special_week,oguri_cap]
 *   node tools/race-sim.mjs train --id special_week --action speed --times 3
 *   node tools/race-sim.mjs demo
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHARACTERS = JSON.parse(readFileSync(join(ROOT, "data", "characters.json"), "utf8"));
const SKILLS = JSON.parse(readFileSync(join(ROOT, "data", "skills.json"), "utf8"));

const CHARACTERS_BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));
const SKILLS_BY_ID = new Map(SKILLS.map((s) => [s.id, s]));

export const STATS = ["speed", "stamina", "power", "guts", "wisdom"];

/** Aptitude grade -> small multiplicative factor. */
export const APTITUDE_FACTOR = {
  S: 1.06, A: 1.03, B: 1.0, C: 0.97, D: 0.94, E: 0.91, F: 0.88, G: 0.85,
};

/** Mood -> race-day form multiplier. */
export const MOOD_FACTOR = {
  awful: 0.96, bad: 0.98, normal: 1.0, good: 1.02, great: 1.04,
};

/** Running style -> target pace by race phase. */
const PACE = {
  nige:   { early: 1.045, mid: 0.995, late: 0.975, finish: 1.02 },
  senko:  { early: 0.99,  mid: 0.995, late: 1.0,   finish: 1.02 },
  sashi:  { early: 0.965, mid: 0.985, late: 1.015, finish: 1.03 },
  oikomi: { early: 0.94,  mid: 0.965, late: 1.01,  finish: 1.05 },
};

/** Default common skills every trainee knows in this prototype. */
export const DEFAULT_COMMON_SKILLS = ["clean_start", "steady_pace", "last_kick"];

const BASE_SPEED = 15.7;
const SPEED_GAIN = 2.8;
const BASE_ENERGY = 100;
const STAMINA_ENERGY = 0.45;
const DRAIN_PER_METER = 0.095;
const DT = 0.05;
const MAX_TIME = 900;

export function distanceCategory(distance) {
  if (distance <= 1400) return "sprint";
  if (distance <= 1800) return "mile";
  if (distance <= 2400) return "medium";
  return "long";
}

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

export function getSkillChance(skill, wisdom) {
  const wisdomFactor = 0.7 + (wisdom / 1200) * 0.6;
  return Math.max(0, Math.min(0.98, skill.chance * wisdomFactor));
}

function phaseOf(progress) {
  if (progress < 0.25) return "early";
  if (progress < 0.65) return "mid";
  if (progress < 0.88) return "late";
  return "finish";
}

function triggerMatches(trigger, runner, total, distance, progress) {
  switch (trigger) {
    case "start":
      return runner.dist < 100;
    case "early":
      return progress >= 0.04 && progress < 0.32;
    case "mid":
      return progress >= 0.32 && progress < 0.7;
    case "late":
      return progress >= 0.7 && progress < 1;
    case "final_corner":
      return runner.dist >= distance - 600 && runner.dist < distance - 250;
    case "final_straight":
      return runner.dist >= distance - 400;
    case "last_spurt":
      return runner.dist >= distance - 300;
    case "stamina_low":
      return runner.energy / runner.maxEnergy < 0.25;
    case "overtake":
      return runner.rank < runner.prevRank;
    case "behind":
      return progress >= 0.3 && runner.rank > Math.ceil(total / 2);
    case "mid_random":
      return progress >= 0.4 && progress < 0.6;
    case "late_random":
      return progress >= 0.72 && progress < 0.86;
    default:
      return false;
  }
}

function createRunner(character, { distance, surface, mood, rngSeed, extraSkillIds }) {
  const category = distanceCategory(distance);
  const distanceGrade = character.aptitudes.distances[category] ?? "G";
  const surfaceGrade = character.aptitudes.surfaces[surface] ?? "G";
  const styleGrade = character.aptitudes.styles[character.style] ?? "G";
  const distanceFactor = APTITUDE_FACTOR[distanceGrade];
  const surfaceFactor = APTITUDE_FACTOR[surfaceGrade];
  const styleFactor = APTITUDE_FACTOR[styleGrade];
  const moodFactor = MOOD_FACTOR[mood] ?? 1.0;
  const s = character.baseStats;

  const skillIds = [character.uniqueSkill, ...DEFAULT_COMMON_SKILLS, ...(extraSkillIds ?? [])];
  const skills = [...new Set(skillIds)]
    .map((id) => SKILLS_BY_ID.get(id))
    .filter(Boolean);

  return {
    character,
    id: character.id,
    name: character.name_ru,
    style: character.style,
    rng: mulberry32(hashString(`${rngSeed}:${character.id}`)),
    vmax: (BASE_SPEED + (SPEED_GAIN * s.speed) / 1200)
      * (0.55 * distanceFactor + 0.45 * surfaceFactor)
      * moodFactor,
    maxEnergy: BASE_ENERGY + STAMINA_ENERGY * s.stamina,
    drainMult: (2 - styleFactor) / (1 + s.wisdom * 0.00035),
    accelRate: 1.8 + (2.4 * s.power) / 1200,
    skills: skills.map((skill) => ({ ...skill, attempted: false })),
    dist: 0,
    v: 0,
    energy: BASE_ENERGY + STAMINA_ENERGY * s.stamina,
    rank: 1,
    prevRank: 1,
    topSpeed: 0,
    finishTime: null,
    activeEffects: [],
    activated: [],
    draft: false,
  };
}

/**
 * Simulate a race.
 *
 * @param {object} options
 * @param {string[]} [options.ids] runner IDs; defaults to core eight.
 * @param {number} [options.distance=1600]
 * @param {"turf"|"dirt"} [options.surface="turf"]
 * @param {number} [options.seed=1]
 * @param {"awful"|"bad"|"normal"|"good"|"great"} [options.mood="normal"]
 * @param {Record<string,string[]>} [options.extraSkillsByRunner]
 * @param {number} [options.dt=0.05]
 */
export function simulateRace(options = {}) {
  const {
    ids = CHARACTERS.filter((c) => c.group === "core").map((c) => c.id),
    distance = 1600,
    surface = "turf",
    seed = 1,
    mood = "normal",
    extraSkillsByRunner = {},
    dt = DT,
  } = options;

  if (!["turf", "dirt"].includes(surface)) throw new Error(`Unknown surface: ${surface}`);
  if (!(distance > 0)) throw new Error(`Invalid distance: ${distance}`);
  if (!ids.length) throw new Error("No runners provided");

  const runners = ids.map((id) => {
    const character = CHARACTERS_BY_ID.get(id);
    if (!character) throw new Error(`Unknown character: ${id}`);
    return createRunner(character, {
      distance,
      surface,
      mood,
      rngSeed: seed,
      extraSkillIds: extraSkillsByRunner[id],
    });
  });

  const category = distanceCategory(distance);
  const finished = [];
  let t = 0;

  const recomputeRanks = () => {
    const order = [...runners].sort((a, b) =>
      (b.finishTime !== null ? distance : b.dist) - (a.finishTime !== null ? distance : a.dist)
      || a.id.localeCompare(b.id));
    order.forEach((runner, index) => {
      runner.prevRank = runner.rank;
      runner.rank = index + 1;
    });
  };

  recomputeRanks();

  while (finished.length < runners.length && t < MAX_TIME) {
    t += dt;
    recomputeRanks();

    for (const runner of runners) {
      if (runner.finishTime !== null) continue;

      const progress = Math.min(1, runner.dist / distance);
      const phase = phaseOf(progress);

      // 1. Skills: each may roll once when its trigger first becomes true.
      for (const skill of runner.skills) {
        if (skill.attempted) continue;
        if (!triggerMatches(skill.trigger, runner, runners.length, distance, progress)) continue;
        skill.attempted = true;
        const chance = getSkillChance(skill, runner.character.baseStats.wisdom);
        if (runner.rng() > chance) continue;

        runner.activated.push({ name: skill.name, at: Math.round(runner.dist) });
        for (const effect of skill.effects) {
          if (effect.kind === "restore") {
            runner.energy = Math.min(runner.maxEnergy, runner.energy + effect.amount);
          } else {
            runner.activeEffects.push({
              kind: effect.kind,
              mult: effect.mult,
              until: runner.dist + effect.duration_m,
            });
          }
        }
      }

      // 2. Expire effects and build multipliers.
      runner.activeEffects = runner.activeEffects.filter((e) => runner.dist < e.until);
      let speedMult = 1;
      let accelMult = 1;
      let drainSaveMult = 1;
      for (const effect of runner.activeEffects) {
        if (effect.kind === "speed") speedMult *= effect.mult;
        if (effect.kind === "accel") accelMult *= effect.mult;
        if (effect.kind === "drain_save") drainSaveMult *= effect.mult;
      }

      // 3. Drafting: running directly behind someone saves a little energy.
      runner.draft = runners.some((other) =>
        other !== runner
        && other.finishTime === null
        && other.dist - runner.dist >= 1
        && other.dist - runner.dist <= 8
        && other.v >= runner.v * 0.97);

      // 4. Target speed.
      const s = runner.character.baseStats;
      let target;
      if (runner.energy <= 0) {
        const breakMult = 0.82 + (0.05 * s.guts) / 1200;
        target = runner.vmax * speedMult * breakMult;
      } else {
        const lowEnergyBonus = runner.energy / runner.maxEnergy < 0.25
          ? 1 + (0.035 * s.guts) / 1200
          : 1;
        target = runner.vmax * speedMult * PACE[runner.style][phase] * lowEnergyBonus;
      }

      // 5. Acceleration and movement.
      const rate = runner.accelRate * accelMult;
      const blend = 1 - Math.exp(-rate * dt);
      runner.v += (target - runner.v) * blend;
      runner.topSpeed = Math.max(runner.topSpeed, runner.v);
      const prevDist = runner.dist;
      runner.dist += runner.v * dt;

      // 6. Energy drain.
      if (runner.energy > 0) {
        const paceFactor = (runner.v / 17) ** 3;
        const draftFactor = runner.draft ? 0.95 : 1;
        const drain = DRAIN_PER_METER * paceFactor * (runner.v * dt)
          * runner.drainMult * drainSaveMult * draftFactor;
        runner.energy = Math.max(0, runner.energy - drain);
      }

      if (runner.dist >= distance) {
        const overshoot = runner.dist - distance;
        const fraction = runner.v > 0 ? (dt * runner.v - overshoot) / (dt * runner.v) : 0;
        runner.finishTime = Math.max(0, t - dt + dt * fraction);
        runner.energyLeftPct = runner.energy / runner.maxEnergy;
        finished.push(runner);
      }
    }
  }

  const results = [...runners]
    .sort((a, b) => (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity) || a.id.localeCompare(b.id))
    .map((runner, index) => ({
      place: index + 1,
      id: runner.id,
      name: runner.name,
      style: runner.style,
      time: runner.finishTime,
      timeText: formatTime(runner.finishTime),
      topSpeed: Number(runner.topSpeed.toFixed(2)),
      energyLeftPct: Number(((runner.energyLeftPct ?? 0) * 100).toFixed(1)),
      activated: runner.activated,
    }));

  return {
    race: {
      distance,
      surface,
      category,
      distanceCategory: category,
      style: "friendly prototype",
      seed,
      mood,
    },
    results,
  };
}

/** Training actions and their base stat gain per session. */
export const TRAINING = {
  speed: { stat: "speed", baseGain: 7 },
  stamina: { stat: "stamina", baseGain: 8 },
  power: { stat: "power", baseGain: 7 },
  guts: { stat: "guts", baseGain: 7 },
  wisdom: { stat: "wisdom", baseGain: 6 },
};

/**
 * Apply training sessions to a copy of a character's base stats.
 * Gain = round(baseGain * (1 + growth[stat]) * (1 - currentStat / 1600)), min 1.
 *
 * @param {object} character entry from characters.json
 * @param {string} action speed|stamina|power|guts|wisdom|rest
 * @param {number} [times=1]
 */
export function applyTraining(character, action, times = 1) {
  if (action === "rest") {
    return {
      id: character.id,
      action,
      stats: { ...character.baseStats },
      log: [{ session: 0, action, note: "Отдых: восстановление, статы не изменились." }],
    };
  }
  const def = TRAINING[action];
  if (!def) throw new Error(`Unknown training action: ${action}`);
  const stats = { ...character.baseStats };
  const log = [];
  for (let i = 1; i <= times; i += 1) {
    const current = stats[def.stat];
    const gain = Math.max(
      1,
      Math.round(def.baseGain * (1 + (character.growth[def.stat] ?? 0)) * (1 - current / 1600)),
    );
    stats[def.stat] = Math.min(1200, current + gain);
    log.push({ session: i, action, stat: def.stat, gain, value: stats[def.stat] });
  }
  return { id: character.id, action, stats, log };
}

/** Simple roster summary for terminal output. */
export function roster() {
  return CHARACTERS.map((c, i) => ({
    no: i + 1,
    id: c.id,
    name_ru: c.name_ru,
    name_en: c.name_en,
    group: c.group,
    dorm: c.dorm,
    style: c.style,
  }));
}

/* ----------------------------- CLI ------------------------------------- */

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

function printRace(result) {
  const r = result.race;
  console.log(`\nЗабег: ${r.distance} м, ${r.surface === "turf" ? "трава" : "грунт"}, ${r.category}, seed=${r.seed}, настроение=${r.mood}\n`);
  const pad = (v, n) => String(v).padEnd(n);
  console.log(
    pad("#", 3) + pad("Имя", 18) + pad("ID", 18) + pad("Время", 10)
    + pad("Топ. скор.", 12) + pad("Силы, %", 9) + "Навыки",
  );
  for (const x of result.results) {
    const skills = x.activated.length
      ? x.activated.map((s) => `${s.name} (${s.at} м)`).join(", ")
      : "—";
    console.log(
      pad(x.place, 3) + pad(x.name, 18) + pad(x.id, 18) + pad(x.timeText, 10)
      + pad(x.topSpeed, 12) + pad(x.energyLeftPct, 9) + skills,
    );
  }
  console.log("");
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] ?? "help";

  if (cmd === "list") {
    for (const c of roster()) {
      console.log(
        `${String(c.no).padStart(2, "0")}  ${c.name_ru.padEnd(18)} ${c.name_en.padEnd(20)} `
        + `${c.group.padEnd(9)} ${c.dorm.padEnd(5)} ${c.style.padEnd(7)} ${c.id}`,
      );
    }
    return;
  }

  if (cmd === "race") {
    const ids = typeof args.ids === "string"
      ? args.ids.split(",").map((s) => s.trim()).filter(Boolean)
      : undefined;
    const result = simulateRace({
      ids,
      distance: args.distance ? Number(args.distance) : 1600,
      surface: args.surface ?? "turf",
      seed: args.seed ? Number(args.seed) : 1,
      mood: args.mood ?? "normal",
    });
    printRace(result);
    return;
  }

  if (cmd === "train") {
    const character = CHARACTERS_BY_ID.get(args.id);
    if (!character) {
      console.error(`Unknown character id: ${args.id}`);
      process.exitCode = 1;
      return;
    }
    const action = args.action ?? "speed";
    const times = args.times ? Number(args.times) : 1;
    const result = applyTraining(character, action, times);
    console.log(`${character.name_ru} (${character.id}) — тренировка: ${action} × ${times}`);
    for (const line of result.log) {
      if (line.note) console.log(`  ${line.note}`);
      else console.log(`  #${line.session}: ${line.stat} +${line.gain} → ${line.value}`);
    }
    console.log("Итог:", JSON.stringify(result.stats));
    return;
  }

  if (cmd === "demo") {
    console.log("=== Стартовая восьмёрка, воскресная миля 1600 м, трава, seed=42 ===");
    printRace(simulateRace({ seed: 42 }));
    console.log("=== Тренировки: Спешл Уик, 3 сессии скорости ===");
    const sw = CHARACTERS_BY_ID.get("special_week");
    const tr = applyTraining(sw, "speed", 3);
    tr.log.forEach((l) => console.log(`  #${l.session}: speed +${l.gain} → ${l.value}`));
    return;
  }

  console.log("Команды:");
  console.log("  node tools/race-sim.mjs list");
  console.log("  node tools/race-sim.mjs race --distance 1600 --surface turf --seed 42 [--ids id1,id2]");
  console.log("  node tools/race-sim.mjs train --id special_week --action speed --times 3");
  console.log("  node tools/race-sim.mjs demo");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
