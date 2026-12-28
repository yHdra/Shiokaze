import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as baseline from "./race-sim.mjs";
import * as core from "./race-core.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = {
  characters: JSON.parse(readFileSync(join(ROOT, "data", "characters.json"), "utf8")),
  skills: JSON.parse(readFileSync(join(ROOT, "data", "skills.json"), "utf8")),
};
const ALL_IDS = DATA.characters.map((c) => c.id);
const CORE_IDS = DATA.characters.filter((c) => c.group === "core").map((c) => c.id);

test("core: protocol and results match baseline race-sim exactly", () => {
  let compared = 0;
  for (const distance of [1200, 1600, 2400, 3000]) {
    for (const surface of ["turf", "dirt"]) {
      for (const seed of [1, 7, 42, 99]) {
        const options = { distance, surface, seed };
        const expected = baseline.simulateRace(options);
        const actual = core.simulateRace(options, DATA);
        assert.deepEqual(actual.race, expected.race);
        assert.deepEqual(actual.results, expected.results);
        compared += 1;
      }
    }
  }
  // Custom lineups, all 26, moods and extra skills.
  const extras = [
    { ids: ALL_IDS, distance: 2400, surface: "turf", seed: 5 },
    { ids: ["special_week", "oguri_cap", "tamamo_cross"], distance: 3000, seed: 7 },
    { ids: ["haru_urara", "rice_shower"], distance: 1200, surface: "dirt", seed: 3 },
    { seed: 3, mood: "awful" },
    { seed: 4, mood: "great" },
    { seed: 11, extraSkillsByRunner: { special_week: ["straight_overtake", "second_wind", "clean_start"] } },
  ];
  for (const options of extras) {
    const expected = baseline.simulateRace(options);
    const actual = core.simulateRace(options, DATA);
    assert.deepEqual(actual.results, expected.results);
    compared += 1;
  }
  assert.ok(compared >= 38);
});

test("core: applyTraining matches baseline race-sim for all characters and actions", () => {
  for (const character of DATA.characters) {
    for (const action of ["speed", "stamina", "power", "guts", "wisdom", "rest"]) {
      assert.deepEqual(core.applyTraining(character, action, 3), baseline.applyTraining(character, action, 3));
    }
  }
});

test("core: telemetry is deterministic and can be switched off", () => {
  const a = core.simulateRace({ seed: 42 }, DATA);
  const b = core.simulateRace({ seed: 42 }, DATA);
  assert.deepEqual(a, b);
  assert.ok(a.telemetry && a.telemetry.ticks > 0);

  const light = core.simulateRace({ seed: 42, telemetry: false }, DATA);
  assert.equal("telemetry" in light, false);
  assert.deepEqual(light.results, a.results);
});

test("core: input validation", () => {
  assert.throws(() => core.simulateRace({ surface: "mud" }, DATA), /Unknown surface/);
  assert.throws(() => core.simulateRace({ ids: ["nobody"] }, DATA), /Unknown character/);
  assert.throws(() => core.simulateRace({ ids: [] }, DATA), /No runners/);
  assert.throws(() => core.simulateRace({ distance: 0 }, DATA), /Invalid distance/);
  assert.throws(() => core.simulateRace({ seed: 1 }), /requires character and skill data/);
});

function checkTelemetry(options) {
  const result = core.simulateRace(options, DATA);
  const { telemetry: t, results } = result;
  const n = results.length;
  const ticks = t.t.length;
  assert.equal(t.ticks, ticks);
  assert.equal(t.runners.length, n);
  assert.equal(t.d.length, n);
  assert.equal(t.v.length, n);
  assert.equal(t.e.length, n);
  assert.equal(t.r.length, n);
  assert.equal(t.dm.length, ticks);
  assert.ok(ticks > 10);
  const ids = new Set(t.runners.map((r) => r.id));

  for (let k = 1; k < ticks; k += 1) assert.ok(t.t[k] > t.t[k - 1], "time is strictly increasing");
  assert.ok(Math.abs(t.t[ticks - 1] - t.duration) < t.dt + 0.011, "telemetry ends at the last finish");

  for (let k = 0; k < ticks; k += 1) {
    const seen = new Set();
    for (let i = 0; i < n; i += 1) {
      const rank = t.r[i][k];
      assert.ok(Number.isInteger(rank) && rank >= 1 && rank <= n, "rank in range");
      seen.add(rank);
    }
    assert.equal(seen.size, n, "ranks are a permutation at every tick");
  }

  for (let i = 0; i < n; i += 1) {
    assert.ok(ids.has(t.runners[i].id));
    for (let k = 0; k < ticks; k += 1) {
      const d = t.d[i][k];
      assert.ok(d >= 0 && d <= t.distance, "distance in range");
      if (k > 0) assert.ok(d >= t.d[i][k - 1] - 1e-9, "distance is non-decreasing");
      assert.ok(t.v[i][k] >= 0 && t.v[i][k] < 30, "speed is sane");
      assert.ok(t.e[i][k] >= 0 && t.e[i][k] <= 100, "energy is a percentage");
    }
    assert.equal(t.d[i][ticks - 1], t.distance, "every runner reaches the finish line");
    const finalRank = t.r[i][ticks - 1];
    const place = results.find((r) => r.id === t.runners[i].id).place;
    assert.equal(finalRank, place, "final live rank equals protocol place");
  }

  // Finish events.
  const finishes = t.events.filter((e) => e.type === "finish");
  assert.equal(finishes.length, n);
  assert.deepEqual(finishes.map((e) => e.place).sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i + 1));
  for (const f of finishes) {
    const row = results.find((r) => r.id === f.runnerId);
    assert.ok(Math.abs(f.t - row.time) < 1e-3, "finish event time matches protocol");
  }

  // Skill events mirror the protocol's activated lists (same names, order and positions).
  const skillEvents = t.events.filter((e) => e.type === "skill");
  for (const row of results) {
    const mine = skillEvents.filter((e) => e.runnerId === row.id);
    assert.deepEqual(mine.map((e) => ({ name: e.name, at: e.at })), row.activated, `skill events match protocol for ${row.id}`);
    const uniq = mine.filter((e) => e.skillType === "unique");
    assert.ok(uniq.length <= 1, "at most one unique activation per runner");
    const uniqueName = DATA.skills.find((s) => s.id === DATA.characters.find((c) => c.id === row.id).uniqueSkill).name;
    assert.equal(uniq.length, row.activated.filter((s) => s.name === uniqueName).length, "unique skill event matches protocol");
    for (const e of uniq) assert.equal(e.name, uniqueName);
  }
  assert.ok(skillEvents.length > 0, "at least one skill fires");

  // Landmarks are crossed once each and in distance order.
  const landmarks = t.events.filter((e) => e.type === "landmark");
  const keys = landmarks.map((e) => e.key);
  assert.equal(new Set(keys).size, keys.length, "each landmark fires once");
  assert.ok(keys.includes("final_corner") && keys.includes("final_straight") && keys.includes("last_spurt"));
  for (let i = 1; i < landmarks.length; i += 1) assert.ok(landmarks[i].dist >= landmarks[i - 1].dist);

  // Drafting: the per-tick bitmask must be exactly reproducible from draft_start/draft_end
  // events (which are tick-aligned), and a drafting runner never drafts behind herself.
  const idxOf = new Map(t.runners.map((r, i) => [r.id, i]));
  const draftEvents = t.events.filter((e) => e.type === "draft_start" || e.type === "draft_end");
  const draftTicks = draftEvents.filter((e) => e.type === "draft_start").length;
  assert.equal(draftTicks, draftEvents.filter((e) => e.type === "draft_end").length, "every draft_start has a matching draft_end");
  assert.ok(draftTicks > 0, "drafting happens in a race");
  let cursor = 0;
  let mask = 0;
  let totalDraftSamples = 0;
  for (let k = 0; k < ticks; k += 1) {
    while (cursor < draftEvents.length && draftEvents[cursor].t <= t.t[k] + 1e-9) {
      const e = draftEvents[cursor];
      cursor += 1;
      const i = idxOf.get(e.runnerId);
      assert.ok(i !== undefined, "draft event references a runner");
      assert.notEqual(e.targetId, e.runnerId, "a runner cannot draft behind herself");
      assert.ok(idxOf.has(e.targetId), "draft target is another runner");
      if (e.type === "draft_start") mask |= (1 << i);
      else mask &= ~(1 << i);
    }
    assert.equal(t.dm[k], mask, `draft mask at tick ${k} matches draft events`);
    totalDraftSamples += t.dm[k].toString(2).replace(/0/g, "").length;
  }
  assert.equal(cursor, draftEvents.length, "all draft events are resolved within the race");
  assert.equal(t.dm[ticks - 1], 0, "nobody is drafting after the finish");
  assert.ok(totalDraftSamples > 0);
  for (let k = 0; k < ticks; k += 1) {
    assert.ok(t.dm[k] >= 0 && t.dm[k] < 2 ** n, "draft mask uses known bits only");
    for (let i = 0; i < n; i += 1) {
      if (t.dm[k] & (1 << i)) assert.ok(t.d[i][k] < t.distance, "a drafting runner is still racing");
    }
  }

  // Overtake and lead-change events reference real runners and are ordered in time.
  for (const e of t.events) {
    if (e.type === "overtake") {
      assert.ok(ids.has(e.by) && ids.has(e.over) && e.passed.includes(e.over));
    }
    if (e.type === "lead_change") {
      assert.ok(ids.has(e.by) && ids.has(e.over) && e.by !== e.over);
    }
    if (e.type === "overtake" || e.type === "lead_change" || e.type === "draft_start" || e.type === "draft_end") {
      assert.ok(e.t >= 0 && e.t <= t.t[ticks - 1] + 1e-6);
    }
  }
  return result;
}

test("telemetry: structure, invariants and event consistency (mile, core eight)", () => {
  const result = checkTelemetry({ distance: 1600, surface: "turf", seed: 42 });
  const types = new Set(result.telemetry.events.map((e) => e.type));
  for (const type of ["skill", "overtake", "lead_change", "landmark", "finish", "draft_start", "draft_end"]) {
    assert.ok(types.has(type), `seed 42 mile has ${type} events`);
  }
  // Protocol of the classic example is unchanged.
  assert.equal(result.results[0].id, "silence_suzuka");
  assert.equal(result.results[0].timeText, "1:31.28");
});

test("telemetry: structure holds for a long dirt race with all 26 runners", () => {
  const result = checkTelemetry({ ids: ALL_IDS, distance: 3000, surface: "dirt", seed: 5 });
  assert.equal(result.results.length, 26);
  assert.ok(result.telemetry.events.some((e) => e.type === "energy_low"), "someone runs low on stamina");
});

test("telemetry: energy thresholds fire when and only when energy crosses them", () => {
  const result = core.simulateRace({ distance: 3600, surface: "turf", seed: 1 }, DATA);
  const t = result.telemetry;
  const low = t.events.filter((e) => e.type === "energy_low");
  const empty = t.events.filter((e) => e.type === "energy_empty");
  assert.ok(low.length > 0, "3600 m race reaches low energy");
  assert.ok(empty.length > 0, "3600 m race empties energy");
  const dt = t.dt;
  for (const e of empty) {
    const i = t.runners.findIndex((r) => r.id === e.runnerId);
    const k = Math.round(e.t / dt);
    assert.ok(Math.min(...t.e[i].slice(0, k + 1)) <= 0.01, "energy reaches zero by the event tick");
    assert.ok(t.e[i][k] <= 0.01, "energy is zero at the event tick");
  }
  for (const e of low) {
    const i = t.runners.findIndex((r) => r.id === e.runnerId);
    const k = Math.round(e.t / dt);
    assert.ok(t.e[i][k] < 25, "energy is below 25% at the low-energy event");
  }
});

test("forecastTraining: deterministic, uses trained stats and keeps lineup", () => {
  const options = { characterId: "special_week", action: "speed", times: 2, distance: 1600, surface: "turf", seed: 42, samples: 4 };
  const a = core.forecastTraining(options, DATA);
  const b = core.forecastTraining(options, DATA);
  assert.deepEqual(a, b);
  assert.equal(a.characterId, "special_week");
  assert.equal(a.samples, 4);
  assert.ok(a.lineup.includes("special_week"));
  assert.ok(a.after.speed > a.before.speed);
  assert.deepEqual(a.gained, { speed: a.after.speed - a.before.speed, stamina: 0, power: 0, guts: 0, wisdom: 0 });
  assert.equal(a.log.length, 2);
  assert.ok(a.baseline.wins >= 0 && a.baseline.wins <= a.samples);
  assert.ok(Number.isFinite(a.baseline.avgTime) && Number.isFinite(a.forecast.avgTime));
  assert.match(a.baseline.bestTimeText, /^\d+:\d{2}\.\d{2}$/);

  // Rest changes nothing, so the forecast is identical before and after.
  const rest = core.forecastTraining({ characterId: "oguri_cap", action: "rest", times: 1, samples: 2 }, DATA);
  assert.deepEqual(rest.before, rest.after);
  assert.deepEqual(rest.baseline, rest.forecast);

  // A heroine outside the lineup is substituted in, so training her matters.
  const outside = core.forecastTraining({ characterId: "haru_urara", action: "speed", times: 3, samples: 2 }, DATA);
  assert.ok(outside.lineup.includes("haru_urara"));
  assert.equal(outside.lineup.length, 8);
  assert.ok(outside.after.speed > outside.before.speed);

  // Training must never make the averaged result worse in a single-stat, fixed-seed comparison:
  // speed only raises vmax, so finish times are equal or better.
  assert.ok(a.forecast.avgTime <= a.baseline.avgTime + 1e-9);
  assert.ok(a.forecast.bestTime <= a.baseline.bestTime + 1e-9);
});
