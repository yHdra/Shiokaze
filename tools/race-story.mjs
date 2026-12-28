/**
 * Shiokaze race story — turns race telemetry into a deterministic "broadcast":
 *   - pre-race: announcer intro, tribune remarks, inner thoughts of the runners;
 *   - feed: live commentary + inner monologues synced to event timestamps;
 *   - finale: protocol, winner quote, reactions of the losers.
 *
 * Pure module: no imports, no Node/browser globals. tools/build-race-demo.mjs
 * strips top-level `export ` keywords and inlines this file into race/index.html.
 * All randomness comes from seeded RNGs derived from the race seed, so the same
 * race always produces the same story, and the story only comments on what the
 * deterministic race core actually did — it never changes results.
 *
 * Text data lives in race/voices.json and is passed in as `data.voices`.
 */

const STORY_SURFACE_WORDS = { turf: "трава", dirt: "грунт" };
const ANNOUNCER_NAME = "Стадион Трэйсена";

function storyHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function storyRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function storyClock(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

function storyFill(template, vars) {
  return String(template).replace(/\{(\w+)\}/g, (match, key) =>
    (vars && Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match));
}

/** Picker that avoids repeating the same variant twice in a row for the same key. */
function storyPicker(rng) {
  const last = new Map();
  return (key, arr) => {
    if (!arr || !arr.length) return null;
    if (arr.length === 1) return arr[0];
    let idx = Math.floor(rng() * arr.length);
    if (idx >= arr.length) idx = arr.length - 1;
    if (idx === last.get(key)) idx = (idx + 1 + Math.floor(rng() * (arr.length - 1))) % arr.length;
    last.set(key, idx);
    return arr[idx];
  };
}

function storyShuffle(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Build the story for a finished race.
 *
 * @param {object} result output of race-core simulateRace() with telemetry
 * @param {{characters: object[], skills: object[], voices: object}} data
 * @returns {{seed:number, distance:number, surface:string, count:number, pre:object[], feed:object[], finale:object, counts:object}}
 */
export function buildRaceStory(result, data) {
  if (!result || !result.telemetry) throw new Error("buildRaceStory requires a simulation result with telemetry");
  if (!data || !data.voices || !data.characters || !data.skills) {
    throw new Error("buildRaceStory requires data { characters, skills, voices }");
  }

  const { race, results, telemetry } = result;
  const events = telemetry.events;
  const dt = telemetry.dt;
  const voices = data.voices;
  const seed = race.seed;
  const N = results.length;
  const lastTick = Math.max(0, telemetry.t.length - 1);

  const charById = new Map(data.characters.map((c) => [c.id, c]));
  const runnerById = new Map(results.map((r) => [r.id, r]));
  const runnerIndex = new Map(telemetry.runners.map((r, i) => [r.id, i]));
  const announcer = voices.announcer;

  const rng = storyRng(storyHash(`${seed}:story`));
  const pick = (arr) => (arr && arr.length ? arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))] : null);

  const runnerPickers = new Map();
  const pickLine = (id, category) => {
    const arr = voices.characters?.[id]?.[category];
    if (!arr || !arr.length) return null;
    let picker = runnerPickers.get(id);
    if (!picker) {
      picker = storyPicker(storyRng(storyHash(`${seed}:voice:${id}`)));
      runnerPickers.set(id, picker);
    }
    return picker(category, arr);
  };

  const tickIndexAt = (t) => Math.max(0, Math.min(lastTick, Math.round(t / dt)));
  const rankAt = (id, t) => {
    const ri = runnerIndex.get(id);
    const ti = tickIndexAt(t);
    return ri === undefined || !telemetry.r[ri] ? N : telemetry.r[ri][ti];
  };
  const orderAt = (t) => {
    const ti = tickIndexAt(t);
    return telemetry.runners
      .map((r, i) => ({ id: r.id, rank: telemetry.r[i][ti] }))
      .sort((a, b) => a.rank - b.rank);
  };

  /* -------------------------------- tribunes -------------------------------- */

  const tribuneIds = Object.keys(voices.tribunes ?? {}).filter((id) => !runnerById.has(id) && charById.has(id));
  let lastTribune = null;
  const pickTribune = () => {
    if (!tribuneIds.length) return null;
    const pool = tribuneIds.length > 1 ? tribuneIds.filter((id) => id !== lastTribune) : tribuneIds;
    return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
  };
  const tribuneLine = (tid, topic, vars) => {
    const t = voices.tribunes[tid];
    const pool = t?.[topic]?.length ? t[topic] : t?.general;
    return storyFill(pick(pool) ?? "", vars);
  };

  /* -------------------------------- pre-race -------------------------------- */

  const pre = [];
  let preSeq = 0;
  const pushPre = (item) => {
    pre.push({
      seq: preSeq++,
      t: 0,
      priority: 0,
      phase: "pre",
      role: "announcer",
      speakerId: null,
      speakerName: ANNOUNCER_NAME,
      runnerId: null,
      voiceKey: "call",
      compact: false,
      ...item,
    });
  };

  const surfaceWord = STORY_SURFACE_WORDS[race.surface] ?? race.surface;
  const rest10 = N % 10;
  const rest100 = N % 100;
  const countWord = rest10 === 1 && rest100 !== 11
    ? "участница"
    : rest10 >= 2 && rest10 <= 4 && !(rest100 >= 12 && rest100 <= 14)
      ? "участницы"
      : "участниц";
  const introVars = { dist: race.distance, surfaceWord, count: `${N} ${countWord}` };
  pushPre({ kind: "call", text: storyFill(pick(announcer.intro) ?? "", introVars) });
  const notes = announcer.surfaceNote?.[race.surface];
  if (notes?.length) pushPre({ kind: "call", text: storyFill(pick(notes), introVars) });

  if (tribuneIds.length) {
    const t1 = pickTribune();
    if (t1) {
      pushPre({
        kind: "call", role: "tribune", speakerId: t1, speakerName: charById.get(t1).name_ru,
        text: tribuneLine(t1, "intro", introVars),
      });
      lastTribune = t1;
    }
    if (tribuneIds.length > 1 && rng() < 0.8) {
      const t2 = pickTribune();
      if (t2) {
        pushPre({
          kind: "call", role: "tribune", speakerId: t2, speakerName: charById.get(t2).name_ru,
          text: tribuneLine(t2, "intro", introVars),
        });
        lastTribune = t2;
      }
    }
  }

  const preCount = N <= 8 ? N : 8;
  const preIds = storyShuffle(results.map((r) => r.id), rng).slice(0, preCount);
  for (const id of preIds) {
    const text = pickLine(id, "prestart");
    if (text == null) continue;
    pushPre({
      kind: "thought", role: "runner", speakerId: id, speakerName: runnerById.get(id).name,
      runnerId: id, text, voiceKey: "prestart",
    });
  }

  /* ---------------------------------- feed ---------------------------------- */

  const feed = [];
  let seq = 0;
  const push = (item) => {
    const entry = {
      seq: seq++,
      t: 0,
      kind: "call",
      role: "announcer",
      speakerId: null,
      speakerName: ANNOUNCER_NAME,
      runnerId: null,
      voiceKey: "call",
      priority: 3,
      compact: false,
      ...item,
    };
    feed.push(entry);
    return entry;
  };

  const lastThoughtAt = new Map();
  const canThink = (id, t, gap) => t - (lastThoughtAt.get(id) ?? -1e9) >= gap;
  const thought = (runnerId, category, t, opts = {}) => {
    const runner = runnerById.get(runnerId);
    if (!runner) return null;
    const text = pickLine(runnerId, category);
    if (text == null) return null;
    const entry = push({
      t: Math.max(0, Number(t.toFixed(3))),
      kind: opts.kind ?? "thought",
      role: "runner",
      speakerId: runnerId,
      speakerName: runner.name,
      runnerId,
      text,
      voiceKey: category,
      priority: opts.priority ?? 3,
      compact: opts.compact ?? false,
      ...(opts.extra ?? {}),
    });
    lastThoughtAt.set(runnerId, t);
    return entry;
  };

  /**
   * Broadcast call: announcer or (if free tribunes exist) a tribune character.
   * `annPool` is the announcer template pool; tribunes use their own `topic` pool.
   */
  const call = ({ t, topic, annPool, vars, priority, kind = "call", voiceKey = "call", runnerId = null, preferTribune = 0, compact = false }) => {
    const useTribune = tribuneIds.length > 0 && rng() < preferTribune;
    if (useTribune) {
      const tid = pickTribune();
      if (tid) {
        lastTribune = tid;
        return push({
          t: Math.max(0, Number(t.toFixed(3))), kind, role: "tribune", speakerId: tid,
          speakerName: charById.get(tid).name_ru, runnerId, topic,
          text: tribuneLine(tid, topic, vars), voiceKey, priority, compact,
        });
      }
    }
    return push({
      t: Math.max(0, Number(t.toFixed(3))), kind, role: "announcer", speakerId: null,
      speakerName: ANNOUNCER_NAME, runnerId, topic,
      text: storyFill(pick(annPool) ?? "", vars), voiceKey, priority, compact,
    });
  };

  // Start.
  call({ t: 0, topic: "start", annPool: announcer.start, vars: {}, priority: 0 });
  const startIds = storyShuffle(results.map((r) => r.id), rng).slice(0, Math.min(3, N));
  startIds.forEach((id, i) => {
    thought(id, "start", 0.15 + i * 0.45, { priority: 3, compact: true });
  });

  // Event cursors / quotas.
  const finishTimeByRunner = new Map();
  for (const e of events) if (e.type === "finish") finishTimeByRunner.set(e.runnerId, e.t);

  const maxOvertakeCalls = N <= 8 ? 11 : 14;
  const maxLeadCalls = N <= 8 ? 8 : 10;
  let overtakeCalls = 0;
  let leadCalls = 0;
  let draftCalls = 0;
  let tiredCount = 0;
  let emptyCount = 0;
  let lastLeadCallAt = -1e9;
  let lastLeadBy = null;
  let lastLeadTickT = -1e9;
  let lastOvertakeCallAt = -1e9;
  let lastDraftCallAt = -1e9;
  const tiredSeen = new Set();
  const emptySeen = new Set();

  // Process events of the same tick in a fixed narrative order so that a pass
  // that makes the passer the new leader is handled as a lead change first
  // (the overtake handler then does not repeat it).
  const eventOrder = {
    lead_change: 0, finish: 1, overtake: 2, skill: 3, landmark: 4,
    energy_low: 5, energy_empty: 6, draft_start: 7, draft_end: 8,
  };
  const orderedEvents = [...events].sort((a, b) =>
    a.t - b.t || (eventOrder[a.type] ?? 9) - (eventOrder[b.type] ?? 9));
  for (const e of orderedEvents) {
    switch (e.type) {
      case "skill": {
        const runner = runnerById.get(e.runnerId);
        if (!runner) break;
        if (e.skillType === "unique") {
          const entry = thought(e.runnerId, "skill", e.t, {
            kind: "skill",
            priority: 1,
            extra: { skillId: e.skillId, skillName: e.name, skillType: "unique", topic: "skill" },
          });
          if (!entry) {
            push({
              t: e.t, kind: "skill", role: "announcer", runnerId: e.runnerId, priority: 1, topic: "skill",
              text: storyFill(pick(announcer.commonSkill) ?? "", { name: runner.name, skill: e.name }),
              voiceKey: "call", skillId: e.skillId, skillName: e.name, skillType: "unique",
            });
          }
        } else {
          push({
            t: e.t, kind: "skill", role: "announcer", runnerId: e.runnerId, priority: 2, compact: true, topic: "commonSkill",
            text: storyFill(pick(announcer.commonSkill) ?? "", { name: runner.name, skill: e.name }),
            voiceKey: "call", skillId: e.skillId, skillName: e.name, skillType: "common",
          });
        }
        break;
      }

      case "landmark": {
        const leaderName = runnerById.get(e.runnerId)?.name ?? e.runnerId;
        const vars = { leader: leaderName };
        if (e.key === "late_kick" || e.key === "final_corner") {
          const pool = announcer.landmark?.[e.key];
          if (pool?.length) call({ t: e.t, topic: e.key, annPool: pool, vars, priority: 0.5, runnerId: e.runnerId });
        } else if (e.key === "final_straight") {
          const pool = announcer.landmark?.final_straight;
          if (pool?.length) call({ t: e.t, topic: "final_straight", annPool: pool, vars, priority: 0.5, runnerId: e.runnerId });
          if (tribuneIds.length && rng() < 0.55) {
            call({ t: e.t + 0.12, topic: "spurt", annPool: announcer.spurt, vars: { runner: leaderName }, priority: 2.2, preferTribune: 1, runnerId: e.runnerId });
          }
        } else if (e.key === "last_spurt") {
          const pool = announcer.landmark?.last_spurt;
          if (pool?.length) call({ t: e.t, topic: "last_spurt", annPool: pool, vars, priority: 0.5, runnerId: e.runnerId });
          if (tribuneIds.length && rng() < 0.9) {
            call({ t: e.t + 0.08, topic: "spurt", annPool: announcer.spurt, vars: { runner: leaderName }, priority: 2.1, preferTribune: 1, runnerId: e.runnerId });
          }
          const contenders = orderAt(e.t).slice(0, N <= 8 ? 4 : 3).map((x) => x.id);
          contenders.forEach((id, i) => {
            if (canThink(id, e.t, 0.6)) {
              thought(id, "spurt", e.t + 0.2 + i * 0.27, { priority: 3.2 });
            }
          });
        }
        break;
      }

      case "lead_change": {
        const fin = finishTimeByRunner.get(e.by);
        if (fin !== undefined && Math.abs(fin - e.t) <= dt * 1.5) break;
        if (leadCalls >= maxLeadCalls) break;
        if (e.t < 2.5 && leadCalls >= 1) break;
        if (e.t - lastLeadCallAt < 1.0) break;
        lastLeadCallAt = e.t;
        lastLeadBy = e.by;
        lastLeadTickT = e.t;
        leadCalls += 1;
        const leaderName = runnerById.get(e.by)?.name ?? e.by;
        call({
          t: e.t, topic: "lead", annPool: announcer.lead, vars: { leader: leaderName },
          priority: 1, runnerId: e.by, preferTribune: 0.4,
        });
        if (rng() < 0.45 && canThink(e.by, e.t, 4)) {
          thought(e.by, "overtake", e.t + 0.22, { priority: 3.5 });
        }
        break;
      }

      case "overtake": {
        if (overtakeCalls >= maxOvertakeCalls) break;
        if (e.t < 1.2) break;
        if (e.t - lastOvertakeCallAt < 0.85) break;
        if (rankAt(e.by, e.t) > (N <= 8 ? 4 : 5)) break;
        const passer = runnerById.get(e.by);
        const passed = runnerById.get(e.over);
        if (!passer || !passed) break;
        // A pass that already got a "new leader" call on the same tick is not repeated.
        const sameAsLeadCall = e.by === lastLeadBy && Math.abs(e.t - lastLeadTickT) <= dt * 1.01;
        if (sameAsLeadCall) break;
        lastOvertakeCallAt = e.t;
        overtakeCalls += 1;
        call({
          t: e.t, topic: "overtake", annPool: announcer.overtake,
          vars: { runner: passer.name, other: passed.name },
          priority: 2, runnerId: e.by, preferTribune: 0.45,
        });
        if (rng() < 0.78 && canThink(e.by, e.t, 4.0)) {
          thought(e.by, "overtake", e.t + 0.14, { priority: 3.6 });
        }
        if (rng() < 0.65 && canThink(e.over, e.t, 4.0)) {
          thought(e.over, "overtaken", e.t + 0.36, { priority: 3.7 });
        }
        break;
      }

      case "draft_start": {
        if (draftCalls >= 2) break;
        if (e.t < 2.5) break;
        if (e.t - lastDraftCallAt < 6) break;
        if (rankAt(e.runnerId, e.t) > (N <= 8 ? 5 : 6)) break;
        if (rng() > 0.82) break;
        const drafter = runnerById.get(e.runnerId);
        const target = runnerById.get(e.targetId);
        if (!drafter || !target) break;
        draftCalls += 1;
        lastDraftCallAt = e.t;
        call({
          t: e.t, topic: "draft", annPool: announcer.draft,
          vars: { runner: drafter.name, other: target.name },
          priority: 4, runnerId: e.runnerId, preferTribune: 0.45,
        });
        break;
      }

      case "energy_low": {
        if (tiredSeen.has(e.runnerId) || tiredCount >= (N <= 8 ? 4 : 5)) break;
        tiredSeen.add(e.runnerId);
        tiredCount += 1;
        thought(e.runnerId, "tired", e.t + 0.1 + (tiredCount - 1) * 0.12, { priority: 3 });
        break;
      }

      case "energy_empty": {
        if (emptySeen.has(e.runnerId) || emptyCount >= (N <= 8 ? 4 : 5)) break;
        emptySeen.add(e.runnerId);
        emptyCount += 1;
        const name = runnerById.get(e.runnerId)?.name ?? e.runnerId;
        if (emptyCount === 1) {
          call({
            t: e.t, topic: "energyEmpty", annPool: announcer.energyEmpty, vars: { runner: name },
            priority: 1.5, preferTribune: 0.35, runnerId: e.runnerId,
          });
        }
        thought(e.runnerId, "empty", e.t + 0.24, { priority: 3 });
        break;
      }

      case "finish": {
        const runner = runnerById.get(e.runnerId);
        if (!runner) break;
        const winner = results[0];
        const gap = Math.max(0, runner.time - winner.time).toFixed(2);
        const vars = { runner: runner.name, time: e.timeText ?? runner.timeText, gap };
        if (e.place === 1) {
          call({
            t: e.t, topic: "finish", annPool: announcer.finish.first, vars,
            priority: 0, kind: "finish", voiceKey: "finish", runnerId: e.runnerId,
          });
          if (tribuneIds.length && rng() < 0.65) {
            call({
              t: e.t + 0.3, topic: "finish", annPool: announcer.finish.first, vars,
              priority: 2, kind: "finish", voiceKey: "finish", runnerId: e.runnerId, preferTribune: 1,
            });
          }
        } else if (e.place === 2 || e.place === 3) {
          const pool = e.place === 2 ? announcer.finish.second : announcer.finish.third;
          call({
            t: e.t, topic: "finish", annPool: pool, vars,
            priority: 1, kind: "finish", voiceKey: "finish", runnerId: e.runnerId,
          });
        } else if (e.place === N && N >= 4) {
          call({
            t: e.t, topic: "finish", annPool: announcer.finish.last, vars,
            priority: 2.5, kind: "finish", voiceKey: "finish", runnerId: e.runnerId,
          });
        }
        break;
      }

      default:
        break;
    }
  }

  // The race clock stops at the last finish: a line scheduled a few tenths of a second
  // after that (or rounded up past the finish) must still appear at the final whistle.
  const raceEnd = telemetry.duration;
  if (Number.isFinite(raceEnd) && raceEnd > 0) {
    for (const item of feed) {
      if (item.t > raceEnd) item.t = raceEnd;
    }
  }
  feed.sort((a, b) => a.t - b.t || a.priority - b.priority || a.seq - b.seq);

  /* --------------------------------- finale --------------------------------- */

  const winner = results[0];
  const quotes = new Map();
  const winnerQuote = pickLine(winner.id, "win");
  if (winnerQuote != null) quotes.set(winner.id, { kind: "win", text: winnerQuote });
  if (N >= 2) {
    const text = pickLine(results[1].id, "lose");
    if (text != null) quotes.set(results[1].id, { kind: "lose", text });
  }
  if (N >= 3) {
    const text = pickLine(results[2].id, "lose");
    if (text != null) quotes.set(results[2].id, { kind: "lose", text });
  }
  if (N >= 4) {
    const last = results[N - 1];
    if (!quotes.has(last.id)) {
      const text = pickLine(last.id, "lose");
      if (text != null) quotes.set(last.id, { kind: "lose", text });
    }
    const middle = results.slice(3, N - 1);
    if (middle.length) {
      const extra = middle[Math.min(middle.length - 1, Math.floor(rng() * middle.length))];
      if (!quotes.has(extra.id)) {
        const text = pickLine(extra.id, "lose");
        if (text != null) quotes.set(extra.id, { kind: "lose", text });
      }
    }
  }

  const skillTypeByKey = new Map();
  for (const e of events) {
    if (e.type === "skill") skillTypeByKey.set(`${e.runnerId}:${e.at}:${e.name}`, e.skillType);
  }

  const protocol = results.map((r) => {
    const quote = quotes.get(r.id) ?? null;
    const gap = r.time - winner.time;
    return {
      place: r.place,
      id: r.id,
      name: r.name,
      style: r.style,
      time: r.time,
      timeText: r.timeText,
      gap: Number(gap.toFixed(3)),
      gapText: r.place === 1 ? "—" : `+${gap.toFixed(2)}`,
      topSpeed: r.topSpeed,
      energyLeftPct: r.energyLeftPct,
      activated: r.activated.map((s) => ({
        ...s,
        unique: skillTypeByKey.get(`${r.id}:${s.at}:${s.name}`) === "unique",
      })),
      quoteKind: quote?.kind ?? null,
      quote: quote?.text ?? null,
    };
  });

  const secondGap = N >= 2 ? Math.max(0, results[1].time - winner.time).toFixed(2) : "0.00";
  // A solo run has no "second place" to gap from: use the dedicated solo headline if present.
  const winnerPool = N === 1 && announcer.winnerSolo?.length ? announcer.winnerSolo : announcer.winner;
  const headline = storyFill(pick(winnerPool) ?? "", {
    runner: winner.name,
    dist: race.distance,
    time: winner.timeText,
    gap: secondGap,
  });

  const reactions = protocol
    .filter((p) => p.quote)
    .map((p) => ({ id: p.id, name: p.name, place: p.place, kind: p.quoteKind, text: p.quote }));

  return {
    seed,
    distance: race.distance,
    surface: race.surface,
    count: N,
    pre,
    feed,
    finale: {
      protocol,
      reactions,
      headline,
      winnerId: winner.id,
      winnerQuote: winnerQuote ?? null,
      secondGapText: `+${secondGap}`,
    },
    counts: {
      pre: pre.length,
      feed: feed.length,
      overtakeCalls,
      leadCalls,
      draftCalls,
      tired: tiredCount,
      empty: emptyCount,
      skillItems: feed.filter((item) => item.kind === "skill").length,
    },
  };
}

/* --------------------------- Kazusa event payload --------------------------- */

const HIGHLIGHT_SCORES = {
  unique_skill: 7,
  lead: 5,
  overtake: 4,
  draft: 4,
  final_corner: 4,
  final_straight: 5,
  last_spurt: 5,
  energyEmpty: 4,
  late_kick: 3,
  spurt_call: 2,
  energy_thought: 3,
  move_thought: 3,
  start_call: 2,
  start_thought: 1,
  prestart_thought: 0,
};

function highlightScore(item) {
  if (item.compact || item.phase === "pre") return 0;
  if (item.kind === "skill") return item.skillType === "unique" ? HIGHLIGHT_SCORES.unique_skill : 0;
  if (item.kind === "finish") return item.priority === 0 ? 6 : 5;
  if (item.kind === "call") {
    if (item.topic === "start") return HIGHLIGHT_SCORES.start_call;
    if (item.topic === "spurt") return HIGHLIGHT_SCORES.spurt_call;
    if (item.topic === "commonSkill") return 0;
    return HIGHLIGHT_SCORES[item.topic] ?? 3;
  }
  // Runner thoughts.
  if (["overtake", "overtaken", "spurt", "tired", "empty"].includes(item.voiceKey)) return HIGHLIGHT_SCORES.energy_thought;
  if (item.voiceKey === "start") return HIGHLIGHT_SCORES.start_thought;
  return 0;
}

/**
 * Compact payload of a finished race for Kazusa (world event / LLM context).
 * No telemetry arrays and no hidden numbers of other runners: only the public
 * protocol, the headline, quotes/reactions and a curated list of highlights.
 * Deterministic for the same race; see docs/RACE-IMPLEMENTATION.md.
 *
 * @param {object} result race simulation result (with telemetry)
 * @param {object} story output of buildRaceStory
 * @param {{highlights?: number}} [options]
 */
export function buildRaceEventPayload(result, story, options = {}) {
  const limit = Math.max(3, Math.min(40, Math.trunc(options.highlights ?? 14)));
  const { race, telemetry } = result;
  const ranked = story.feed
    .map((item, index) => ({ item, index, score: highlightScore(item) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.item.t - b.item.t || a.index - b.index)
    .slice(0, limit)
    .sort((a, b) => a.item.t - b.item.t || a.index - b.index);

  const highlights = ranked.map(({ item }) => ({
    t: item.t,
    topic: item.topic ?? item.voiceKey,
    kind: item.kind,
    role: item.role,
    speakerId: item.speakerId,
    speakerName: item.speakerName,
    runnerId: item.runnerId ?? null,
    ...(item.skillName ? { skillName: item.skillName, skillType: item.skillType } : {}),
    text: item.text,
  }));

  const winner = story.finale.protocol[0];
  const lineup = telemetry.runners.map((r) => r.id);
  return {
    schema: "shiokaze.race.event.v1",
    race: {
      distance: race.distance,
      surface: race.surface,
      category: race.category,
      seed: race.seed,
      mood: race.mood,
    },
    lineup,
    determinismKey: `${race.distance}|${race.surface}|${race.seed}|${race.mood}|${lineup.join(",")}`,
    headline: story.finale.headline,
    winner: { id: winner.id, name: winner.name, timeText: winner.timeText, quote: story.finale.winnerQuote },
    protocol: story.finale.protocol.map((row) => ({
      place: row.place,
      id: row.id,
      name: row.name,
      style: row.style,
      time: row.time,
      timeText: row.timeText,
      gap: row.gap,
      gapText: row.gapText,
      topSpeed: row.topSpeed,
      energyLeftPct: row.energyLeftPct,
      activated: row.activated.map((s) => ({ name: s.name, at: s.at, unique: s.unique })),
      quote: row.quote,
      quoteKind: row.quoteKind,
    })),
    reactions: story.finale.reactions.map((r) => ({ ...r })),
    highlights,
    counts: { ...story.counts },
  };
}

/* ------------------------------ text formatting ------------------------------ */

/** One feed line as plain text (used by the CLI report and by tests). */
export function formatStoryLine(item, { withTime = true } = {}) {
  const stamp = withTime && item.phase !== "pre" ? `[${storyClock(item.t)}] ` : "        ";
  const body = item.role === "announcer"
    ? `📣 ${item.text}`
    : item.role === "tribune"
      ? `🎙 ${item.speakerName}: ${item.text}`
      : item.kind === "skill" && item.speakerId
        ? `✨ ${item.speakerName} — «${item.skillName}»: «${item.text}»`
        : `💭 ${item.speakerName}: «${item.text}»`;
  return `${stamp}${body}`;
}

/** Protocol table (places, times, gaps, top speed, energy left, skills). */
export function formatProtocolText(story, race = null) {
  const lines = [];
  if (race) {
    const surfaceWord = STORY_SURFACE_WORDS[race.surface] ?? race.surface;
    lines.push(`Забег: ${race.distance} м, ${surfaceWord}, ${race.category}, seed=${race.seed}, настроение=${race.mood}`);
    lines.push("");
  }
  const pad = (value, width) => String(value).padEnd(width);
  const padL = (value, width) => String(value).padStart(width);
  lines.push(
    `${pad("#", 3)}${pad("Имя", 20)}${pad("ID", 18)}${pad("Время", 9)}${pad("Отрыв", 9)}${pad("Топ. скор.", 11)}${pad("Силы, %", 9)}Навыки`,
  );
  for (const row of story.finale.protocol) {
    const skills = row.activated.length
      ? row.activated.map((s) => `${s.unique ? "★ " : ""}${s.name} (${s.at} м)`).join(", ")
      : "—";
    lines.push(
      `${pad(row.place, 3)}${pad(row.name, 20)}${pad(row.id, 18)}${pad(row.timeText, 9)}${pad(row.gapText, 9)}`
      + `${pad(row.topSpeed, 11)}${pad(row.energyLeftPct, 9)}${skills}`,
    );
  }
  return lines.join("\n");
}

/** Live broadcast lines (pre-race + feed). */
export function formatStoryText(story) {
  const lines = [];
  lines.push("—— Перед стартом ——");
  for (const item of story.pre) lines.push(formatStoryLine(item, { withTime: false }));
  lines.push("");
  lines.push("—— Репортаж с трибуны ——");
  for (const item of story.feed) lines.push(formatStoryLine(item));
  return lines.join("\n");
}

/** Finale: headline, protocol, winner quote and reactions. */
export function formatFinaleText(story, race = null) {
  const lines = [];
  lines.push("—— Финиш ——");
  lines.push(`🏆 ${story.finale.headline}`);
  if (story.finale.winnerQuote) {
    const winner = story.finale.protocol[0];
    lines.push(`💬 ${winner.name}: «${story.finale.winnerQuote}»`);
  }
  for (const reaction of story.finale.reactions) {
    if (reaction.id === story.finale.winnerId) continue;
    const row = story.finale.protocol.find((p) => p.id === reaction.id);
    lines.push(`💬 ${reaction.name} (${row.place} место): «${reaction.text}»`);
  }
  lines.push("");
  lines.push("—— Протокол ——");
  lines.push(formatProtocolText(story, race));
  return lines.join("\n");
}

/** Complete text report: header, protocol, broadcast and finale. */
export function formatRaceReport(story, race) {
  const surfaceWord = STORY_SURFACE_WORDS[race.surface] ?? race.surface;
  const bar = "═".repeat(62);
  const lines = [];
  lines.push(bar);
  lines.push(`  ШИОКАЗЕ · СКАЧКИ ТРЭЙСЕНА · ${race.distance} м · ${surfaceWord.toUpperCase()} · seed ${race.seed}`);
  lines.push(bar);
  lines.push("");
  lines.push("—— Протокол забега ——");
  lines.push(formatProtocolText(story, null));
  lines.push("");
  lines.push(formatStoryText(story));
  lines.push("");
  lines.push(formatFinaleText(story, null));
  return lines.join("\n");
}
