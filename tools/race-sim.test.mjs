import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  applyTraining,
  formatTime,
  getSkillChance,
  roster,
  simulateRace,
} from "./race-sim.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHARACTERS = JSON.parse(readFileSync(join(ROOT, "data", "characters.json"), "utf8"));
const SKILLS = JSON.parse(readFileSync(join(ROOT, "data", "skills.json"), "utf8"));
const SKILLS_BY_ID = new Map(SKILLS.map((s) => [s.id, s]));
const CORE_IDS = CHARACTERS.filter((c) => c.group === "core").map((c) => c.id);

test("roster: 26 characters, 8 core, unique snake_case ids", () => {
  assert.equal(CHARACTERS.length, 26);
  assert.equal(CORE_IDS.length, 8);
  assert.equal(new Set(CHARACTERS.map((c) => c.id)).size, 26);
  for (const c of CHARACTERS) {
    assert.match(c.id, /^[a-z][a-z0-9_]*$/);
    assert.ok(c.name_ru && c.name_en);
  }
  const hishi = CHARACTERS.find((c) => c.id === "hishi_amazon");
  assert.equal(hishi.name_ru, "Хиши Амазон");
  assert.equal(hishi.name_en, "Hishi Amazon");
  assert.ok(!CHARACTERS.some((c) => c.name_ru.includes("Хиси ")));
});

test("skills: unique skill per character + common pool", () => {
  assert.equal(SKILLS.length, 36);
  assert.equal(new Set(SKILLS.map((s) => s.id)).size, SKILLS.length);
  for (const c of CHARACTERS) {
    assert.ok(SKILLS_BY_ID.has(c.uniqueSkill), `${c.id} has unique skill`);
  }
  for (const s of SKILLS) {
    assert.ok(["unique", "common"].includes(s.type));
    if (s.type === "unique") {
      assert.ok(CHARACTERS.some((c) => c.id === s.owner), `${s.id} owner exists`);
    } else {
      assert.equal(s.owner, null);
    }
    assert.ok(s.effects.length > 0);
  }
});

test("race: deterministic for the same seed", () => {
  const a = simulateRace({ seed: 42 });
  const b = simulateRace({ seed: 42 });
  assert.deepEqual(a, b);
});

test("race: core eight finish with unique places and ascending times", () => {
  const race = simulateRace({ seed: 42 });
  assert.equal(race.results.length, 8);
  assert.deepEqual(race.results.map((r) => r.place), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(new Set(race.results.map((r) => r.id)).size, 8);
  for (let i = 1; i < race.results.length; i += 1) {
    assert.ok(race.results[i].time >= race.results[i - 1].time);
  }
  for (const r of race.results) {
    assert.ok(r.time > 0 && Number.isFinite(r.time));
    assert.match(r.timeText, /^\d:\d{2}\.\d{2}$/);
    assert.ok(r.energyLeftPct >= 0 && r.energyLeftPct <= 100);
  }
  assert.ok(race.results.some((r) => r.activated.length > 0), "at least one skill triggers");
});

test("race: all 26 can run a mile and a long race", () => {
  const ids = CHARACTERS.map((c) => c.id);
  const mile = simulateRace({ ids, distance: 1600, seed: 5 });
  assert.equal(mile.results.length, 26);
  assert.equal(mile.race.category, "mile");
  const long = simulateRace({ ids, distance: 3000, seed: 5 });
  assert.equal(long.results.length, 26);
  assert.equal(long.race.category, "long");
  for (const r of long.results) assert.ok(Number.isFinite(r.time) && r.time > 0);
});

test("training: raises only the chosen stat and has diminishing returns", () => {
  const sw = CHARACTERS.find((c) => c.id === "special_week");
  const result = applyTraining(sw, "speed", 4);
  assert.equal(result.log.length, 4);
  assert.equal(result.stats.stamina, sw.baseStats.stamina);
  assert.equal(result.stats.wisdom, sw.baseStats.wisdom);
  assert.ok(result.stats.speed > sw.baseStats.speed);
  const gains = result.log.map((l) => l.gain);
  for (let i = 1; i < gains.length; i += 1) {
    assert.ok(gains[i] <= gains[i - 1], `gain should not grow: ${gains}`);
  }
  assert.equal(result.log.at(-1).value, sw.baseStats.speed + gains.reduce((a, b) => a + b, 0));
});

test("training: rest changes nothing", () => {
  const tamamo = CHARACTERS.find((c) => c.id === "tamamo_cross");
  const result = applyTraining(tamamo, "rest", 1);
  assert.deepEqual(result.stats, tamamo.baseStats);
  assert.ok(result.log[0].note);
});

test("skill chance rises with wisdom and is capped", () => {
  const skill = SKILLS_BY_ID.get("best_in_japan");
  const low = getSkillChance(skill, 100);
  const high = getSkillChance(skill, 1000);
  assert.ok(high > low);
  assert.ok(high <= 0.98);
  assert.ok(getSkillChance({ chance: 2 }, 1200) <= 0.98);
});

test("formatTime and roster helpers", () => {
  assert.equal(formatTime(93.45), "1:33.45");
  assert.equal(roster().length, 26);
});
