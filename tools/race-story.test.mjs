import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { simulateRace } from "./race-core.mjs";
import {
  buildRaceEventPayload,
  buildRaceStory,
  formatFinaleText,
  formatProtocolText,
  formatRaceReport,
  formatStoryLine,
  formatStoryText,
} from "./race-story.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = {
  characters: JSON.parse(readFileSync(join(ROOT, "data", "characters.json"), "utf8")),
  skills: JSON.parse(readFileSync(join(ROOT, "data", "skills.json"), "utf8")),
  voices: JSON.parse(readFileSync(join(ROOT, "race", "voices.json"), "utf8")),
};
const ALL_IDS = DATA.characters.map((c) => c.id);
const CORE_IDS = DATA.characters.filter((c) => c.group === "core").map((c) => c.id);
const VOICE_CATEGORIES = ["prestart", "start", "overtake", "overtaken", "tired", "empty", "spurt", "skill", "win", "lose"];
const ALLOWED_VOICE_KEYS = new Set(["prestart", ...VOICE_CATEGORIES, "call", "finish"]);

function raceStory(options) {
  const result = simulateRace(options, DATA);
  return { result, story: buildRaceStory(result, DATA) };
}

test("voices: all 26 characters have complete, non-empty voice sets", () => {
  const { characters } = DATA.voices;
  assert.deepEqual(Object.keys(characters).sort(), [...ALL_IDS].sort());
  const colors = new Set();
  const initials = new Set();
  for (const character of DATA.characters) {
    const voice = characters[character.id];
    assert.ok(voice, `${character.id} has a voice`);
    assert.match(voice.color, /^#[0-9a-f]{6}$/i, `${character.id} color`);
    assert.ok(!colors.has(voice.color), `${character.id} color is unique`);
    colors.add(voice.color);
    assert.ok(typeof voice.initials === "string" && voice.initials.length >= 1 && voice.initials.length <= 3);
    assert.ok(!initials.has(voice.initials), `${character.id} initials are unique`);
    initials.add(voice.initials);
    for (const category of VOICE_CATEGORIES) {
      const lines = voice[category];
      assert.ok(Array.isArray(lines) && lines.length >= 2, `${character.id}.${category} has at least 2 variants`);
      for (const line of lines) {
        assert.equal(typeof line, "string");
        assert.ok(line.trim().length >= 8, `${character.id}.${category}: line is not empty`);
        assert.ok(!/[{}]/.test(line), `${character.id}.${category}: no template placeholders`);
        assert.ok(!/https?:\/\//.test(line));
      }
      assert.equal(new Set(lines).size, lines.length, `${character.id}.${category}: no duplicate variants`);
    }
  }
});

test("voices: spelling rules (Хиши through «ш», no OC from the old draft)", () => {
  const raw = JSON.stringify(DATA.voices);
  assert.equal(DATA.characters.find((c) => c.id === "hishi_amazon").name_ru, "Хиши Амазон");
  assert.match(raw, /Хиши/, "other heroines refer to her as «Хиши» (e.g. Doto: «Ради Хиши!»)");
  assert.ok(!/Хиси/i.test(raw), "no «Хиси» spelling anywhere in voices");
  for (const oc of ["Янта", "Руна", "Лада", "Ива", "Кита", "Сора", "Иска", "Фьорд"]) {
    assert.ok(!new RegExp(`(^|[^А-Яа-яЁё])${oc}([^А-Яа-яЁё]|$)`).test(raw), `no OC name «${oc}»`);
  }
  // Every mention of the character's name uses the canonical Russian spelling.
  assert.match(DATA.voices.characters.hishi_amazon.prestart.join(" "), /Дото|Голд Шип/);
});

test("voices: announcer and tribunes are structurally complete", () => {
  const { announcer, tribunes, characters } = DATA.voices;
  for (const key of ["intro", "surfaceNote", "start", "lead", "overtake", "draft", "commonSkill", "spurt", "energyEmpty", "finish", "landmark", "winner"]) {
    assert.ok(announcer[key], `announcer.${key}`);
  }
  for (const pool of ["intro", "start", "lead", "overtake", "draft", "commonSkill", "spurt", "energyEmpty", "winner", "winnerSolo"]) {
    assert.ok(Array.isArray(announcer[pool]) && announcer[pool].length >= 2, `announcer.${pool} has variants`);
  }
  for (const surface of ["turf", "dirt"]) assert.ok(announcer.surfaceNote[surface].length >= 2);
  for (const place of ["first", "second", "third", "last"]) assert.ok(announcer.finish[place].length >= 2);
  for (const key of ["late_kick", "final_corner", "final_straight", "last_spurt"]) assert.ok(announcer.landmark[key].length >= 2);
  assert.ok(!announcer.landmark.early_end && !announcer.landmark.finish_phase, "unused landmarks stay silent");

  const allowedAnnouncer = new Set(["dist", "surfaceWord", "count", "leader", "runner", "other", "name", "skill", "time", "gap"]);
  const templateVars = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  for (const [pool, lines] of Object.entries(announcer)) {
    if (Array.isArray(lines)) {
      for (const line of lines) for (const v of templateVars(line)) assert.ok(allowedAnnouncer.has(v), `announcer.${pool} placeholder {${v}}`);
    }
  }
  for (const lines of Object.values(announcer.landmark)) for (const line of lines) {
    for (const v of templateVars(line)) assert.ok(["leader"].includes(v), "landmark templates only use {leader}");
  }
  for (const place of Object.values(announcer.finish)) for (const line of place) {
    for (const v of templateVars(line)) assert.ok(["runner", "time", "gap"].includes(v), "finish templates use {runner},{time},{gap}");
  }
  for (const surface of Object.values(announcer.surfaceNote)) for (const line of surface) {
    assert.ok(!/\{/.test(line), "surface notes have no placeholders");
  }

  const allowedTribune = new Set(["leader", "runner", "other"]);
  for (const [id, voice] of Object.entries(tribunes)) {
    assert.ok(ALL_IDS.includes(id), `tribune ${id} is a canonical character`);
    for (const key of ["intro", "lead", "overtake", "spurt", "finish", "draft", "general"]) {
      assert.ok(Array.isArray(voice[key]) && voice[key].length >= 2, `tribune ${id}.${key}`);
      for (const line of voice[key]) {
        for (const v of templateVars(line)) assert.ok(allowedTribune.has(v), `tribune ${id}.${key} placeholder {${v}}`);
      }
    }
    // All tribunes are heroines with voices of their own.
    assert.ok(characters[id], `tribune ${id} also has runner lines`);
  }
  assert.ok(Object.keys(tribunes).length >= 5);
});

test("story: deterministic for the same seed and sensitive to the seed", () => {
  const a = raceStory({ distance: 1600, seed: 42 });
  const b = raceStory({ distance: 1600, seed: 42 });
  assert.deepEqual(a.story, b.story);
  assert.equal(formatRaceReport(a.story, a.result.race), formatRaceReport(b.story, b.result.race));

  const c = raceStory({ distance: 1600, seed: 43 });
  assert.notEqual(formatRaceReport(a.story, a.result.race), formatRaceReport(c.story, c.result.race));
});

test("story: every skill event from telemetry appears in the feed", () => {
  for (const options of [{ distance: 1600, seed: 42 }, { ids: ALL_IDS, distance: 2400, seed: 5 }, { distance: 3600, seed: 1 }]) {
    const { result, story } = raceStory(options);
    const skillEvents = result.telemetry.events.filter((e) => e.type === "skill");
    const skillItems = story.feed.filter((item) => item.kind === "skill");
    assert.equal(skillItems.length, skillEvents.length, "one feed item per skill activation");
    for (const event of skillEvents) {
      const matches = skillItems.filter((item) =>
        item.t === event.t && item.runnerId === event.runnerId && item.skillId === event.skillId
        && item.skillName === event.name && item.skillType === event.skillType);
      assert.ok(matches.length >= 1, `feed has ${event.runnerId} «${event.name}» at ${event.t}`);
    }
    assert.ok(skillItems.some((item) => item.skillType === "unique" && item.role === "runner"), "unique skills come with the runner's inner voice");
    assert.ok(skillEvents.some((e) => e.skillType === "unique"), "at least one unique skill fires");
  }
});

test("story: feed is ordered, well-formed and speakers obey the rules", () => {
  for (const options of [{ distance: 1600, seed: 42 }, { distance: 3000, surface: "dirt", seed: 7 }, { ids: ALL_IDS, distance: 1600, seed: 5 }]) {
    const { result, story } = raceStory(options);
    const runnerIds = new Set(result.results.map((r) => r.id));
    const duration = result.telemetry.duration;

    assert.ok(story.pre.length >= 5, "pre-race block is not empty");
    assert.ok(story.feed.length >= 20, "feed is rich enough");
    assert.equal(story.pre[0].role, "announcer");
    assert.ok(story.pre.every((item) => item.phase === "pre" && item.t === 0));

    for (let i = 1; i < story.feed.length; i += 1) {
      assert.ok(story.feed[i].t >= story.feed[i - 1].t, "feed is sorted by time");
    }
    for (const item of [...story.pre, ...story.feed]) {
      assert.ok(["announcer", "tribune", "runner"].includes(item.role));
      assert.ok(["call", "thought", "skill", "finish"].includes(item.kind));
      assert.ok(ALLOWED_VOICE_KEYS.has(item.voiceKey), `voiceKey ${item.voiceKey}`);
      assert.ok(typeof item.text === "string" && item.text.length > 0);
      assert.ok(!/[{}]/.test(item.text), `no unfilled placeholders in «${item.text}»`);
      if (item.role === "announcer") {
        assert.equal(item.speakerId, null);
        assert.equal(item.speakerName, "Стадион Трэйсена");
      } else if (item.role === "tribune") {
        assert.ok(DATA.characters.some((c) => c.id === item.speakerId), "tribune is a known heroine");
        assert.ok(!runnerIds.has(item.speakerId), "a tribune never comments on her own race");
        assert.equal(item.speakerName, DATA.characters.find((c) => c.id === item.speakerId).name_ru);
      } else {
        assert.ok(runnerIds.has(item.speakerId), "runner thought belongs to a runner in this race");
        assert.equal(item.runnerId, item.speakerId);
        assert.equal(item.speakerName, result.results.find((r) => r.id === item.speakerId).name);
        if (item.voiceKey !== "call" && item.voiceKey !== "finish") {
          assert.ok(DATA.voices.characters[item.speakerId][item.voiceKey].includes(item.text), "runner line comes from her voice set");
        }
      }
      if (item.phase !== "pre") {
        assert.ok(item.t >= 0 && item.t <= duration + 1e-6, `feed timestamp ${item.t} within race time (${duration})`);
      }
      if (item.kind === "skill") {
        assert.ok(item.skillId && item.skillName && item.skillType);
      }
    }

    // A feed always opens with the start call and ends with a finish call.
    assert.equal(story.feed[0].kind, "call");
    assert.ok(story.feed.some((item) => item.kind === "finish" && item.role === "announcer"), "finish is called");
    // The clock stops at the last finish: every line is revealed by the end of the race.
    assert.equal(story.feed.at(-1).t, duration, "the last feed line falls on the final whistle");
  }
});

test("story: race narrative hits every key beat (start, overtakes, spurt, tiredness, empty energy, finish)", () => {
  const mile = raceStory({ distance: 1600, seed: 42 });
  const cats = (story) => new Set(story.feed.map((item) => item.voiceKey));
  const mileCats = cats(mile.story);
  for (const key of ["start", "overtake", "overtaken", "spurt", "skill", "finish", "call"]) {
    assert.ok(mileCats.has(key), `mile seed 42 includes ${key}`);
  }
  assert.ok(mile.story.feed.some((item) => item.voiceKey === "call" && item.t === 0), "start call at 0:00");
  assert.ok(mile.story.feed.some((item) => item.voiceKey === "call" && /Последн|Финишн|Прямая/.test(item.text)), "final-straight / last-spurt commentary");
  assert.ok(mile.story.counts.overtakeCalls >= 3);
  assert.ok(mile.story.feed.filter((item) => item.voiceKey === "overtake" && item.role === "runner").length >= 2);
  assert.ok(mile.story.feed.filter((item) => item.voiceKey === "overtaken" && item.role === "runner").length >= 2);

  // A marathon empties stamina: "tired" (<25%) and "empty" (0%) thoughts must appear.
  for (const seed of [1, 2, 3]) {
    const long = raceStory({ distance: 3600, surface: "turf", seed });
    const longCats = cats(long.story);
    assert.ok(long.result.telemetry.events.some((e) => e.type === "energy_low"));
    assert.ok(longCats.has("tired"), `marathon seed ${seed} has tired thoughts`);
    const emptyEvents = long.result.telemetry.events.filter((e) => e.type === "energy_empty");
    if (emptyEvents.length) {
      assert.ok(longCats.has("empty"), `marathon seed ${seed} has empty-energy thoughts`);
      const emptyThoughts = long.story.feed.filter((item) => item.voiceKey === "empty");
      for (const item of emptyThoughts) {
        assert.ok(emptyEvents.some((e) => e.runnerId === item.runnerId), "empty-energy thought follows a real energy_empty event");
      }
    }
  }
  const marathon = raceStory({ distance: 3600, surface: "turf", seed: 1 });
  assert.ok(cats(marathon.story).has("empty"), "seed 1 marathon includes an empty-energy reaction");
  assert.ok(marathon.story.feed.some((item) => item.voiceKey === "call" && /сил|хода/.test(item.text)), "announcer notes the collapse");
});

test("story: finale protocol, gaps, winner and loser quotes", () => {
  const { result, story } = raceStory({ distance: 1600, seed: 42 });
  const { protocol, reactions, headline, winnerId, winnerQuote } = story.finale;
  const winner = result.results[0];
  assert.equal(protocol.length, 8);
  assert.equal(winnerId, winner.id);
  assert.deepEqual(protocol.map((p) => p.place), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(protocol[0].gapText, "—");
  assert.equal(protocol[0].gap, 0);
  assert.equal(protocol[1].gapText, "+1.08");
  assert.ok(protocol[1].gap > 0);
  assert.ok(protocol.every((p, i) => i === 0 || p.time >= protocol[i - 1].time));
  assert.ok(protocol.every((p) => p.activated.every((s) => typeof s.unique === "boolean")));
  assert.ok(protocol.some((p) => p.activated.some((s) => s.unique)), "unique skills are flagged in the protocol");
  assert.ok(DATA.voices.characters[winner.id].win.includes(winnerQuote), "winner quote is her own line");
  assert.equal(protocol[0].quote, winnerQuote);
  assert.equal(protocol[0].quoteKind, "win");
  assert.ok(headline.includes(winner.name) && headline.includes(winner.timeText));
  assert.ok(reactions.length >= 4, "winner + podium + at least one more reaction");
  assert.equal(reactions[0].id, winner.id);
  for (const reaction of reactions) {
    const row = protocol.find((p) => p.id === reaction.id);
    assert.ok(row, "reaction belongs to a runner in the protocol");
    assert.equal(reaction.place, row.place);
    if (reaction.kind === "win") {
      assert.equal(row.place, 1);
      assert.ok(DATA.voices.characters[row.id].win.includes(reaction.text));
    } else {
      assert.equal(reaction.kind, "lose");
      assert.ok(row.place > 1);
      assert.ok(DATA.voices.characters[row.id].lose.includes(reaction.text));
    }
  }
  // Every place 2..8 has a loser line available even if only some are quoted.
  for (const row of protocol.slice(1, 4)) assert.ok(row.quote && row.quoteKind === "lose", `${row.place} place reacts`);
  assert.ok(protocol[7].quote, "the last finisher reacts");

  // Small fields: two runners and a single runner must not crash.
  const duo = raceStory({ ids: ["special_week", "oguri_cap"], distance: 1600, seed: 42 });
  assert.equal(duo.story.finale.protocol.length, 2);
  assert.ok(duo.story.finale.reactions.some((r) => r.kind === "win"));
  assert.ok(duo.story.finale.reactions.some((r) => r.kind === "lose"));
  const solo = raceStory({ ids: ["special_week"], distance: 1200, seed: 1 });
  assert.equal(solo.story.finale.protocol.length, 1);
  assert.equal(solo.story.finale.protocol[0].quoteKind, "win");
  assert.equal(solo.story.finale.reactions.length, 1);
  assert.ok(solo.story.finale.headline.includes("Спешл Уик") && solo.story.finale.headline.includes(solo.story.finale.protocol[0].timeText));
  assert.ok(!/втор/i.test(solo.story.finale.headline), "a solo race does not talk about a second place");
  assert.ok(!/[{}]/.test(solo.story.finale.headline));

  // All 26: full protocol with 26 unique places and reactions.
  const all = raceStory({ ids: ALL_IDS, distance: 1600, seed: 5 });
  assert.equal(all.story.finale.protocol.length, 26);
  assert.deepEqual(all.story.finale.protocol.map((p) => p.place), Array.from({ length: 26 }, (_, i) => i + 1));
  assert.ok(all.story.finale.reactions.length >= 4 && all.story.finale.reactions.length < 26);
  assert.ok(all.story.finale.protocol.every((p) => p.gap >= 0 && Number.isFinite(p.gap)));
  // With every tribune running there is nobody left on the tribune — feed still works, no tribune items.
  assert.ok(all.story.feed.every((item) => item.role !== "tribune"));
  assert.ok(all.story.feed.length >= 40);
  // All 26 also get pre-race thoughts (capped at 8 in pre, the rest speak during the race).
  const speakers = new Set([...all.story.pre, ...all.story.feed].filter((i) => i.role === "runner").map((i) => i.speakerId));
  assert.ok(speakers.size >= 10, "many heroines speak during an all-star race");
});

test("event payload: compact, deterministic and free of telemetry arrays", () => {
  const { result, story } = raceStory({ distance: 1600, seed: 42 });
  const payload = buildRaceEventPayload(result, story, { highlights: 12 });
  const again = buildRaceEventPayload(result, story, { highlights: 12 });
  assert.deepEqual(payload, again, "payload is deterministic");
  assert.equal(payload.schema, "shiokaze.race.event.v1");
  assert.deepEqual(payload.race, { distance: 1600, surface: "turf", category: "mile", seed: 42, mood: "normal" });
  assert.equal(payload.lineup.length, 8);
  assert.equal(payload.determinismKey, `1600|turf|42|normal|${CORE_IDS.join(",")}`);
  assert.equal(payload.protocol.length, 8);
  assert.deepEqual(payload.protocol, story.finale.protocol.map((row) => ({ ...row })));
  assert.equal(payload.headline, story.finale.headline);
  assert.equal(payload.winner.id, result.results[0].id);
  assert.equal(payload.winner.quote, story.finale.winnerQuote);
  assert.deepEqual(payload.reactions, story.finale.reactions);
  assert.ok(payload.highlights.length > 0 && payload.highlights.length <= 12);
  for (let i = 1; i < payload.highlights.length; i += 1) {
    assert.ok(payload.highlights[i].t >= payload.highlights[i - 1].t, "highlights are chronological");
  }
  for (const item of payload.highlights) {
    assert.ok(item.text && item.speakerName && item.topic && item.kind && item.role);
    assert.ok(item.topic !== "commonSkill", "compact common-skill spam is filtered out of highlights");
    assert.ok(item.t >= 0 && item.t <= result.telemetry.duration + 1e-6);
  }
  const hasUnique = payload.highlights.some((item) => item.kind === "skill" && item.skillType === "unique");
  assert.ok(hasUnique, "unique skill moments are highlighted");
  const hasFinish = payload.highlights.some((item) => item.kind === "finish");
  assert.ok(hasFinish, "the finish is highlighted");

  // No telemetry data leaks into the payload and the whole thing stays small enough for a prompt.
  const keys = Object.keys(payload);
  for (const forbidden of ["telemetry", "events", "feed", "pre"]) assert.ok(!keys.includes(forbidden), `payload has no ${forbidden}`);
  const json = JSON.stringify(payload);
  assert.ok(json.length < 30_000, `payload is compact (${json.length} chars)`);
  assert.ok(!/"(d|v|e|r|dm|t)":\[/.test(json), "no series arrays in payload");

  // Limit is respected and a different limit changes the highlight count.
  const small = buildRaceEventPayload(result, story, { highlights: 5 });
  assert.equal(small.highlights.length, 5);
  const large = buildRaceEventPayload(result, story, { highlights: 30 });
  assert.ok(large.highlights.length >= payload.highlights.length);

  // All 26 runners: full protocol, highlights still capped.
  const all = raceStory({ ids: ALL_IDS, distance: 1600, seed: 5 });
  const allPayload = buildRaceEventPayload(all.result, all.story);
  assert.equal(allPayload.protocol.length, 26);
  assert.equal(allPayload.lineup.length, 26);
  assert.ok(allPayload.highlights.length <= 14);
  assert.ok(JSON.stringify(allPayload).length < 45_000);
});

test("story: text report helpers render the whole broadcast", () => {
  const { result, story } = raceStory({ distance: 1600, seed: 42 });
  const report = formatRaceReport(story, result.race);
  assert.match(report, /ШИОКАЗЕ · СКАЧКИ ТРЭЙСЕНА · 1600 м · ТРАВА · seed 42/);
  assert.match(report, /Протокол забега/);
  assert.match(report, /Перед стартом/);
  assert.match(report, /Репортаж с трибуны/);
  assert.match(report, /Финиш/);
  assert.ok(report.includes("Сайленс Сузука"));
  assert.ok(report.includes("1:31.28"));
  assert.ok(report.includes("Тихий отрыв"));
  assert.ok(report.includes(story.finale.headline));
  assert.ok(report.split("\n").length > 50);

  const protocol = formatProtocolText(story, result.race);
  assert.match(protocol, /Забег: 1600 м, трава, mile, seed=42/);
  assert.match(protocol, /★ Холодный расчёт \(1200 м\)/);

  assert.ok(formatStoryText(story).includes("—— Перед стартом ——"));
  assert.ok(formatFinaleText(story, result.race).includes("—— Протокол ——"));

  const preLine = formatStoryLine(story.pre[0]);
  assert.ok(!/^\[\d/.test(preLine), "pre-race lines have no race clock");
  const feedLine = formatStoryLine(story.feed.find((i) => i.kind === "thought"));
  assert.match(feedLine, /^\[\d:\d{2}\.\d{2}\] 💭 /);
  const skillLine = formatStoryLine(story.feed.find((i) => i.kind === "skill" && i.skillType === "unique"));
  assert.match(skillLine, /✨ .+ — «.+»: «.+»/);
  const callLine = formatStoryLine(story.feed.find((i) => i.role === "announcer" && i.kind === "call"));
  assert.match(callLine, /📣 /);
});
