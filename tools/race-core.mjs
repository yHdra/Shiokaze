/**
 * Shiokaze race core — pure, deterministic race simulation with telemetry, events
 * and training forecast.
 *
 * This module has NO Node.js imports and no browser globals: the same file is used
 *   - by Node (tools/race-cli.mjs, tests, forecastTraining),
 *   - and inlined into race/index.html by tools/build-race-demo.mjs.
 * Because of the second use, the build script strips top-level `export ` keywords;
 * keep exports as `export const|function|let` at the beginning of a line and avoid
 * default exports, static module imports, Node globals and CommonJS here
 * (tools/build-race-demo.mjs rejects them loudly when assembling the bundle).
 *
 * The race physics is a line-for-line port of tools/race-sim.mjs (same constants,
 * same order of RNG calls, same formulas). tools/race-core.test.mjs asserts that
 * `simulateRace` returns the exact same { race, results } as race-sim for a matrix
 * of configurations. On top of that, the core records:
 *   - telemetry: a sample every tick (positions, speeds, energy, live ranks, draft mask),
 *   - events: skill activations, overtakes, lead changes, drafting, energy thresholds,
 *     landmarks (final corner / straight / last spurt) and finishes.
 *
 * Usage (Node):
 *   import { simulateRace, forecastTraining } from "./race-core.mjs";
 *   const result = simulateRace({ distance: 1600, seed: 42 }, { characters, skills });
 *   const forecast = forecastTraining({ characterId: "special_week", action: "speed", times: 1 }, { characters, skills });
 */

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
export const PACE = {
  nige:   { early: 1.045, mid: 0.995, late: 0.975, finish: 1.02 },
  senko:  { early: 0.99,  mid: 0.995, late: 1.0,   finish: 1.02 },
  sashi:  { early: 0.965, mid: 0.985, late: 1.015, finish: 1.03 },
  oikomi: { early: 0.94,  mid: 0.965, late: 1.01,  finish: 1.05 },
};

/** Default common skills every trainee knows in this prototype. */
export const DEFAULT_COMMON_SKILLS = ["clean_start", "steady_pace", "last_kick"];

/**
 * Distances offered by the demo and recommended for the CLI.
 * 1200/1600/2400/3000 are the canonical set; 3600 ("марафон") is an optional
 * extra on which stamina actually runs out (energy hits 0) — useful to see
 * the "empty" reactions and the guts bonus after exhaustion.
 */
export const RACE_DISTANCES = [1200, 1600, 2400, 3000, 3600];

export const SURFACE_LABELS = { turf: "трава", dirt: "грунт" };

export const STYLE_LABELS = {
  nige: "бег в отрыве",
  senko: "впереди / за лидером",
  sashi: "поздний обгон",
  oikomi: "из глубины",
};

/** Training actions and their base stat gain per session. */
export const TRAINING = {
  speed: { stat: "speed", baseGain: 7 },
  stamina: { stat: "stamina", baseGain: 8 },
  power: { stat: "power", baseGain: 7 },
  guts: { stat: "guts", baseGain: 7 },
  wisdom: { stat: "wisdom", baseGain: 6 },
};

export const TRAINING_LABELS = {
  speed: "Скорость",
  stamina: "Выносливость",
  power: "Сила",
  guts: "Характер",
  wisdom: "Мудрость",
  rest: "Отдых",
};

const BASE_SPEED = 15.7;
const SPEED_GAIN = 2.8;
const BASE_ENERGY = 100;
const STAMINA_ENERGY = 0.45;
const DRAIN_PER_METER = 0.095;
export const DT = 0.05;
const MAX_TIME = 900;

export const MAX_STAT = 1200;

export function distanceCategory(distance) {
  if (distance <= 1400) return "sprint";
  if (distance <= 1800) return "mile";
  if (distance <= 2400) return "medium";
  return "long";
}

export const CATEGORY_LABELS = {
  sprint: "спринт",
  mile: "миля",
  medium: "средняя дистанция",
  long: "длинная дистанция",
};

/** Qualitative stat rank (same scale as docs/RACE-TRAINING-SYSTEM.md). */
export function statGrade(value) {
  if (value >= 1100) return "S";
  if (value >= 950) return "A";
  if (value >= 800) return "B";
  if (value >= 650) return "C";
  if (value >= 500) return "D";
  if (value >= 350) return "E";
  if (value >= 200) return "F";
  return "G";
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

function createRunner(character, { distance, surface, mood, rngSeed, extraSkillIds, skillsById }) {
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
    .map((id) => skillsById.get(id))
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

function roundTo(value, digits) {
  const k = 10 ** digits;
  return Math.round(value * k) / k;
}

/**
 * Simulate a race and record telemetry + events.
 *
 * @param {object} options
 * @param {string[]} [options.ids] runner IDs; defaults to core eight.
 * @param {number} [options.distance=1600]
 * @param {"turf"|"dirt"} [options.surface="turf"]
 * @param {number} [options.seed=1]
 * @param {"awful"|"bad"|"normal"|"good"|"great"} [options.mood="normal"]
 * @param {Record<string,string[]>} [options.extraSkillsByRunner]
 * @param {Record<string,object>} [options.statsByRunner] partial stat overrides (training forecast)
 * @param {number} [options.dt=0.05]
 * @param {boolean} [options.telemetry=true] set false to skip telemetry (fast forecast runs)
 * @param {{characters: object[], skills: object[]}} data
 */
export function simulateRace(options = {}, data) {
  if (!data || !Array.isArray(data.characters) || !Array.isArray(data.skills)) {
    throw new Error("simulateRace(options, { characters, skills }) requires character and skill data");
  }
  const charactersById = new Map(data.characters.map((c) => [c.id, c]));
  const skillsById = new Map(data.skills.map((s) => [s.id, s]));

  const {
    ids = data.characters.filter((c) => c.group === "core").map((c) => c.id),
    distance = 1600,
    surface = "turf",
    seed = 1,
    mood = "normal",
    extraSkillsByRunner = {},
    statsByRunner = {},
    dt = DT,
    telemetry: withTelemetry = true,
  } = options;

  if (!["turf", "dirt"].includes(surface)) throw new Error(`Unknown surface: ${surface}`);
  if (!(distance > 0)) throw new Error(`Invalid distance: ${distance}`);
  if (!ids.length) throw new Error("No runners provided");

  const runners = ids.map((id) => {
    const base = charactersById.get(id);
    if (!base) throw new Error(`Unknown character: ${id}`);
    const character = statsByRunner[id]
      ? { ...base, baseStats: { ...base.baseStats, ...statsByRunner[id] } }
      : base;
    return createRunner(character, {
      distance,
      surface,
      mood,
      rngSeed: seed,
      extraSkillIds: extraSkillsByRunner[id],
      skillsById,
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

  /* ----------------------------- telemetry state ----------------------------- */

  const events = [];
  const telemetry = withTelemetry
    ? {
      dt,
      distance,
      surface,
      runners: runners.map((r, i) => ({
        id: r.id,
        name: r.name,
        short: r.character.short ?? r.name,
        style: r.style,
        lane: i,
      })),
      t: [],
      d: runners.map(() => []),
      v: runners.map(() => []),
      e: runners.map(() => []),
      r: runners.map(() => []),
      dm: [],
      events,
      ticks: 0,
      duration: 0,
    }
    : null;

  /** Live order: finished runners first (by finish time), then by distance; ties by id. */
  const liveOrder = () => [...runners].sort((a, b) => {
    const af = a.finishTime !== null;
    const bf = b.finishTime !== null;
    if (af && bf) return a.finishTime - b.finishTime;
    if (af !== bf) return af ? -1 : 1;
    const ad = af ? distance : a.dist;
    const bd = bf ? distance : b.dist;
    return bd - ad || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });

  let prevOrder = withTelemetry ? liveOrder() : null;
  const landmarkThresholds = [
    { key: "early_end", at: distance * 0.25 },
    { key: "late_kick", at: distance * 0.65 },
    { key: "final_corner", at: distance - 600 },
    { key: "final_straight", at: distance - 400 },
    { key: "last_spurt", at: distance - 300 },
    { key: "finish_phase", at: distance * 0.88 },
  ].filter((m) => m.at > 0 && m.at < distance).sort((a, b) => a.at - b.at);
  const landmarksDone = new Set();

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
        if (telemetry) {
          events.push({
            type: "skill",
            t: roundTo(t, 3),
            dist: roundTo(runner.dist, 3),
            at: Math.round(runner.dist),
            runnerId: runner.id,
            skillId: skill.id,
            name: skill.name,
            skillType: skill.type,
            trigger: skill.trigger,
          });
        }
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
      const draftTarget = runners.find((other) =>
        other !== runner
        && other.finishTime === null
        && other.dist - runner.dist >= 1
        && other.dist - runner.dist <= 8
        && other.v >= runner.v * 0.97) ?? null;
      const wasDraft = runner.draft;
      runner.draft = Boolean(draftTarget);
      if (telemetry && runner.draft !== wasDraft) {
        if (runner.draft) {
          runner._draftTarget = draftTarget.id;
          events.push({
            type: "draft_start", t: roundTo(t, 3), dist: roundTo(runner.dist, 3),
            runnerId: runner.id, targetId: draftTarget.id,
          });
        } else {
          events.push({
            type: "draft_end", t: roundTo(t, 3), dist: roundTo(runner.dist, 3),
            runnerId: runner.id, targetId: runner._draftTarget ?? null,
          });
          runner._draftTarget = null;
        }
      }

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
        if (telemetry) {
          if (runner.draft) {
            runner.draft = false;
            events.push({
              type: "draft_end", t: roundTo(t, 3), dist: distance,
              runnerId: runner.id, targetId: runner._draftTarget ?? null,
            });
            runner._draftTarget = null;
          }
          events.push({
            type: "finish", t: roundTo(runner.finishTime, 4), dist: distance,
            runnerId: runner.id, place: finished.length, timeText: formatTime(runner.finishTime),
          });
        }
      }

      if (telemetry) {
        const pct = runner.energy / runner.maxEnergy;
        if (pct < 0.25 && !runner._wasLow) {
          runner._wasLow = true;
          events.push({
            type: "energy_low", t: roundTo(t, 3), dist: roundTo(Math.min(runner.dist, distance), 3),
            runnerId: runner.id, pct: roundTo(pct * 100, 2),
          });
        } else if (pct >= 0.25) {
          runner._wasLow = false;
        }
        if (runner.energy <= 0 && !runner._wasEmpty) {
          runner._wasEmpty = true;
          events.push({
            type: "energy_empty", t: roundTo(t, 3), dist: roundTo(Math.min(runner.dist, distance), 3),
            runnerId: runner.id,
          });
        } else if (runner.energy > 0) {
          runner._wasEmpty = false;
        }
      }
    }

    /* ------------------------- end-of-tick telemetry ------------------------- */

    if (telemetry) {
      const order = liveOrder();
      const prevPos = new Map(prevOrder.map((r, i) => [r, i]));

      order.forEach((r, idx) => {
        const old = prevPos.get(r);
        if (old !== undefined && idx < old) {
          const passed = prevOrder.slice(idx, old).map((p) => p.id);
          events.push({
            type: "overtake", t: roundTo(t, 3), dist: roundTo(Math.min(r.dist, distance), 3),
            by: r.id, over: passed[0], passed,
          });
        }
      });
      if (order[0] !== prevOrder[0]) {
        events.push({
          type: "lead_change", t: roundTo(t, 3), dist: roundTo(Math.min(order[0].dist, distance), 3),
          by: order[0].id, over: prevOrder[0].id,
        });
      }
      prevOrder = order;

      const leader = order[0];
      const leaderDist = Math.min(leader.dist, distance);
      for (const mark of landmarkThresholds) {
        if (!landmarksDone.has(mark.key) && leaderDist >= mark.at) {
          landmarksDone.add(mark.key);
          events.push({
            type: "landmark", key: mark.key, t: roundTo(t, 3), dist: roundTo(mark.at, 3),
            runnerId: leader.id,
          });
        }
      }

      telemetry.t.push(roundTo(t, 3));
      let mask = 0;
      order.forEach((r, idx) => { r._liveRank = idx + 1; });
      runners.forEach((r, idx) => {
        telemetry.d[idx].push(roundTo(Math.min(r.dist, distance), 3));
        telemetry.v[idx].push(r.finishTime !== null ? 0 : roundTo(r.v, 3));
        telemetry.e[idx].push(roundTo((r.energy / r.maxEnergy) * 100, 2));
        telemetry.r[idx].push(r._liveRank);
        if (r.draft) mask |= (1 << idx);
      });
      telemetry.dm.push(mask);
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

  if (telemetry) {
    telemetry.ticks = telemetry.t.length;
    telemetry.duration = results.reduce((max, r) => Math.max(max, r.time ?? 0), 0);
  }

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
    ...(telemetry ? { telemetry } : {}),
  };
}

/**
 * Apply training sessions to a copy of a character's base stats.
 * Gain = round(baseGain * (1 + growth[stat]) * (1 - currentStat / 1600)), min 1.
 * Mirrors applyTraining() from tools/race-sim.mjs.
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
    stats[def.stat] = Math.min(MAX_STAT, current + gain);
    log.push({ session: i, action, stat: def.stat, gain, value: stats[def.stat] });
  }
  return { id: character.id, action, stats, log };
}

/**
 * Training forecast: apply a training action to one heroine and compare her
 * results in a series of seeded races before and after (all other runners and
 * the form stay the same).
 *
 * @param {object} options
 * @param {string} options.characterId
 * @param {string} options.action speed|stamina|power|guts|wisdom|rest
 * @param {number} [options.times=1]
 * @param {number} [options.distance=1600]
 * @param {"turf"|"dirt"} [options.surface="turf"]
 * @param {number} [options.seed=42] first seed of the series; races use seed, seed+1, ...
 * @param {string[]} [options.ids] lineup; defaults to the core eight (with substitution if needed)
 * @param {number} [options.samples=5]
 * @param {object} data { characters, skills }
 */
export function forecastTraining(options = {}, data) {
  const {
    characterId,
    action = "speed",
    times = 1,
    distance = 1600,
    surface = "turf",
    seed = 42,
    mood = "normal",
    ids,
    samples = 5,
  } = options;
  const base = data.characters.find((c) => c.id === characterId);
  if (!base) throw new Error(`Unknown character: ${characterId}`);
  const trained = applyTraining(base, action, times);

  let lineup = ids ? [...ids] : [...data.characters.filter((c) => c.group === "core").map((c) => c.id)];
  lineup = [...new Set(lineup)];
  if (!lineup.includes(characterId)) {
    if (lineup.length >= 8) lineup = [...lineup.slice(0, -1), characterId];
    else lineup = [...lineup, characterId];
  }

  const one = (extra, i) => simulateRace({
    ids: lineup,
    distance,
    surface,
    seed: seed + i,
    mood,
    ...(extra ? { statsByRunner: { [characterId]: trained.stats } } : {}),
    telemetry: false,
  }, data).results.find((r) => r.id === characterId);

  const series = (trainedRun) => {
    let wins = 0;
    let podiums = 0;
    let placeSum = 0;
    let timeSum = 0;
    let bestTime = Infinity;
    for (let i = 0; i < samples; i += 1) {
      const row = one(trainedRun, i);
      if (row.place === 1) wins += 1;
      if (row.place <= 3) podiums += 1;
      placeSum += row.place;
      timeSum += row.time;
      bestTime = Math.min(bestTime, row.time);
    }
    return {
      wins,
      podiums,
      avgPlace: roundTo(placeSum / samples, 2),
      avgTime: roundTo(timeSum / samples, 3),
      bestTime: roundTo(bestTime, 3),
      bestTimeText: formatTime(bestTime),
    };
  };

  const baseline = series(false);
  const forecast = series(true);
  const gained = {};
  for (const stat of STATS) gained[stat] = trained.stats[stat] - base.baseStats[stat];

  return {
    characterId,
    action,
    times,
    distance,
    surface,
    seed,
    samples,
    lineup,
    before: { ...base.baseStats },
    after: trained.stats,
    beforeGrades: Object.fromEntries(STATS.map((s) => [s, statGrade(base.baseStats[s])])),
    afterGrades: Object.fromEntries(STATS.map((s) => [s, statGrade(trained.stats[s])])),
    gained,
    log: trained.log,
    baseline,
    forecast,
  };
}
