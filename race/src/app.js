/* Шиоказе · Скачки Трэйсена — клиентская логика демо.
 * Внутри общей IIFE сборки доступны: DATA, sim-ядро (simulateRace, forecastTraining, formatTime,
 * statGrade, STATS, TRAINING, TRAINING_LABELS, STYLE_LABELS, CATEGORY_LABELS, distanceCategory...)
 * и генератор истории (buildRaceStory). Никаких сетевых запросов и внешних библиотек. */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const SVG_NS = "http://www.w3.org/2000/svg";
  const CHARS = new Map(DATA.characters.map((c) => [c.id, c]));
  const SKILLS = new Map(DATA.skills.map((s) => [s.id, s]));
  const CORE_IDS = DATA.characters.filter((c) => c.group === "core").map((c) => c.id);
  const ALL_IDS = DATA.characters.map((c) => c.id);
  const SURFACE_WORD = { turf: "трава", dirt: "грунт" };
  const STAT_LABELS = { speed: "Скорость", stamina: "Выносливость", power: "Сила", guts: "Характер", wisdom: "Мудрость" };
  const DISTANCE_OPTIONS = [
    { distance: 1200, label: "1200", hint: "спринт" },
    { distance: 1600, label: "1600", hint: "миля" },
    { distance: 2400, label: "2400", hint: "средняя" },
    { distance: 3000, label: "3000", hint: "длинная" },
    { distance: 3600, label: "3600", hint: "марафон" },
  ];
  const SPEED_OPTIONS = [0.5, 1, 2, 4, 8];
  const SPEED_BAR_MAX = 21.5;
  const TRACK_PALETTES = {
    turf: {
      base: "#2f7d57", base2: "#256a49", infield: "#1a4e3b", infield2: "#12382b",
      laneA: "rgba(255,255,255,0.055)", laneB: "rgba(0,0,0,0.08)",
      divider: "rgba(255,255,255,0.26)", edge: "rgba(255,255,255,0.62)",
      infieldText: "#f0fff7", infieldMuted: "rgba(240,255,247,0.66)", ring: "rgba(255,255,255,0.12)",
    },
    dirt: {
      base: "#96643a", base2: "#82552f", infield: "#603f27", infield2: "#4a2f1c",
      laneA: "rgba(255,255,255,0.06)", laneB: "rgba(0,0,0,0.085)",
      divider: "rgba(255,240,220,0.28)", edge: "rgba(255,240,220,0.58)",
      infieldText: "#fff5e8", infieldMuted: "rgba(255,245,232,0.7)", ring: "rgba(255,255,255,0.13)",
    },
  };

  /* ------------------------------- utilities ------------------------------- */

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function pluralRu(n, one, few, many) {
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  }

  function voiceOf(id) { return DATA.voices.characters[id]; }
  function runnerColor(id) { return voiceOf(id)?.color ?? "#94a3b8"; }
  function runnerInitials(id) { return voiceOf(id)?.initials ?? (CHARS.get(id)?.short ?? String(id)).slice(0, 2); }
  function runnerShort(id) { return CHARS.get(id)?.short ?? CHARS.get(id)?.name_ru ?? id; }
  function runnerName(id) { return CHARS.get(id)?.name_ru ?? id; }

  function hexToRgb(hex) {
    const h = String(hex).replace("#", "");
    const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
    const num = parseInt(full, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }
  function contrastInk(hex) {
    const [r, g, b] = hexToRgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 158 ? "#0b1220" : "#ffffff";
  }
  function softColor(hex, alpha) {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  /** Tiny DOM builder. attrs: class, text, html, style, dataset, on<event>, hidden, title, ... */
  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === null || value === undefined || value === false) continue;
        if (key === "class") node.className = value;
        else if (key === "text") node.textContent = value;
        else if (key === "html") node.innerHTML = value;
        else if (key === "dataset") Object.assign(node.dataset, value);
        else if (key === "style") node.setAttribute("style", value);
        else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
        else node.setAttribute(key, value === true ? "" : String(value));
      }
    }
    const append = (child) => {
      if (child === null || child === undefined || child === false) return;
      if (Array.isArray(child)) { child.forEach(append); return; }
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    };
    children.forEach(append);
    return node;
  }

  function svgEl(tag, attrs = {}, parent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === null || value === undefined) continue;
      node.setAttribute(key, String(value));
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  /* --------------------------------- state --------------------------------- */

  const form = {
    distance: 1600,
    surface: "turf",
    seed: 42,
    mode: "core", // "core" | "all" | "custom"
    customIds: [...CORE_IDS],
  };

  const state = {
    speed: 2,
    clock: 0,
    prevClock: 0,
    playing: false,
    seeking: false,
    resumeAfterSeek: false,
    duration: 0,
    finishedShown: false,
    result: null,
    story: null,
    telemetry: null,
    geo: null,
    lastRunKey: null,
    markers: new Map(),
    rows: new Map(),
    rankById: new Map(),
    lastOrderKey: null,
    feedEls: [],
    feedCursor: 0,
    feedStick: true,
    skillEvents: [],
    skillCursor: 0,
    effectsByRunner: new Map(),
    finishById: new Map(),
    statCache: { leader: null, gap: null, finish: null, progress: null },
    lastTs: 0,
  };

  function resolveIds(source = form) {
    if (source.mode === "core") return [...CORE_IDS];
    if (source.mode === "all") return [...ALL_IDS];
    return source.customIds.filter((id) => CHARS.has(id));
  }
  function formKey() {
    return `${form.mode}|${resolveIds().join(",")}|${form.distance}|${form.surface}|${readSeed() ?? "?"}`;
  }
  function readSeed() {
    const input = $("#seedInput");
    if (!input) return form.seed;
    const raw = input.value.trim();
    if (raw === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.trunc(value) : null;
  }

  /* ----------------------------- track geometry ---------------------------- */

  function buildGeometry(count) {
    const W = 1000;
    const padX = 44;
    const padTop = 30;
    const padBottom = 34;
    const laneH = count <= 8 ? 26 : count <= 10 ? 24 : Math.max(11, Math.floor(280 / count));
    const outerBand = count * laneH;
    let ih = count <= 10 ? 86 : Math.max(40, 86 - (count - 10) * 3);
    let iw = Math.min(240, 500 - padX - outerBand);
    if (iw - ih < 96) ih = Math.max(28, iw - 96);
    const outerH = ih + outerBand;
    const outerW = iw + outerBand;
    const cx = W / 2;
    const cy = padTop + outerH;
    const H = padTop + outerH * 2 + padBottom;
    return {
      W, H, cx, cy, laneH, ih, iw, outerBand, outerH, outerW,
      straightHalf: iw - ih, count,
      markerR: Math.max(5.4, Math.min(12.5, laneH * 0.42)),
      finishX: cx + (iw - ih),
    };
  }

  /**
   * Point on a lane centerline for progress s in [0, 1].
   * The oval is traversed clockwise (screen coords): start/finish just after the home
   * straight, so runners leave into the right curve, go across the top and come home
   * along the bottom straight from left to right.
   */
  function lanePoint(geo, lane, s) {
    const r = geo.ih + (lane + 0.5) * geo.laneH;
    const sh = geo.straightHalf;
    const arc = Math.PI * r;
    const straight = 2 * sh;
    const total = 2 * arc + 2 * straight;
    let l = ((s % 1) + 1) % 1 * total;
    if (l < arc) {
      const theta = Math.PI / 2 - l / r;
      return { x: geo.cx + sh + r * Math.cos(theta), y: geo.cy + r * Math.sin(theta) };
    }
    l -= arc;
    if (l < straight) return { x: geo.cx + sh - l, y: geo.cy - r };
    l -= straight;
    if (l < arc) {
      const theta = -Math.PI / 2 - l / r;
      return { x: geo.cx - sh + r * Math.cos(theta), y: geo.cy + r * Math.sin(theta) };
    }
    l -= arc;
    return { x: geo.cx - sh + l, y: geo.cy + r };
  }

  /* ------------------------------- setup UI -------------------------------- */

  function buildSetupControls() {
    const distBox = $("#distanceChips");
    distBox.innerHTML = "";
    for (const opt of DISTANCE_OPTIONS) {
      distBox.appendChild(h("button", {
        class: "chip", type: "button", "data-distance": String(opt.distance), "aria-pressed": String(form.distance === opt.distance),
        onclick: () => {
          if (form.distance === opt.distance) return;
          form.distance = opt.distance;
          refreshSetup();
        },
      }, h("span", { class: "chip-main", text: opt.label }), h("span", { class: "chip-sub", text: opt.hint })));
    }

    const surfBox = $("#surfaceChips");
    surfBox.innerHTML = "";
    for (const key of ["turf", "dirt"]) {
      surfBox.appendChild(h("button", {
        class: "chip", type: "button", "data-surface": key, "aria-pressed": String(form.surface === key),
        onclick: () => {
          if (form.surface === key) return;
          form.surface = key;
          refreshSetup();
        },
      }, key === "turf" ? "Трава" : "Грунт"));
    }

    const lineupBox = $("#lineupChips");
    lineupBox.innerHTML = "";
    for (const [mode, label] of [["core", "Стартовая восьмёрка"], ["all", "Все 26"], ["custom", "Свой состав"]]) {
      lineupBox.appendChild(h("button", {
        class: "chip", type: "button", "data-mode": mode, "aria-pressed": String(form.mode === mode),
        onclick: () => {
          if (form.mode === mode) return;
          if (mode === "custom") form.customIds = resolveIds(form);
          form.mode = mode;
          refreshSetup();
        },
      }, label));
    }

    const grid = $("#customGrid");
    grid.innerHTML = "";
    for (const c of DATA.characters) {
      const color = runnerColor(c.id);
      grid.appendChild(h("button", {
        class: "chip char", type: "button", "data-id": c.id, "aria-pressed": String(form.customIds.includes(c.id)),
        title: `${c.name_ru} · ${c.id}`, style: `--c:${color}`,
        onclick: () => {
          const i = form.customIds.indexOf(c.id);
          if (i >= 0) form.customIds.splice(i, 1);
          else form.customIds.push(c.id);
          refreshSetup();
        },
      }, h("span", { class: "dot" }), c.short ?? c.name_ru));
    }
    $("#customCore").addEventListener("click", () => { form.customIds = [...CORE_IDS]; refreshSetup(); });
    $("#customAll").addEventListener("click", () => { form.customIds = [...ALL_IDS]; refreshSetup(); });

    const speedBox = $("#speedBtns");
    speedBox.innerHTML = "";
    for (const speed of SPEED_OPTIONS) {
      speedBox.appendChild(h("button", {
        class: "speed-btn", type: "button", "data-speed": String(speed), "aria-pressed": String(state.speed === speed),
        title: `Скорость воспроизведения ×${speed}`,
        onclick: () => {
          state.speed = speed;
          for (const btn of speedBox.children) btn.setAttribute("aria-pressed", String(Number(btn.dataset.speed) === state.speed));
        },
      }, `${speed}×`));
    }

    const select = $("#trainChar");
    select.innerHTML = "";
    for (const c of DATA.characters) {
      const skill = SKILLS.get(c.uniqueSkill);
      select.appendChild(h("option", { value: c.id, text: `${c.name_ru} · «${skill?.name ?? c.uniqueSkill}»` }));
    }
    select.value = "special_week";
  }

  function refreshSetup() {
    for (const btn of $("#distanceChips").children) btn.setAttribute("aria-pressed", String(Number(btn.dataset.distance) === form.distance));
    for (const btn of $("#surfaceChips").children) btn.setAttribute("aria-pressed", String(btn.dataset.surface === form.surface));
    for (const btn of $("#lineupChips").children) btn.setAttribute("aria-pressed", String(btn.dataset.mode === form.mode));
    for (const btn of $("#customGrid").children) btn.setAttribute("aria-pressed", String(form.customIds.includes(btn.dataset.id)));

    const category = distanceCategory(form.distance);
    $("#distanceHint").textContent = `${CATEGORY_LABELS[category] ?? category}: ${form.distance} м. На 3600 м силы по-настоящему заканчиваются.`;
    $("#surfaceHint").textContent = form.surface === "turf"
      ? "Трава быстрее: выше шансы у быстрых и техничных."
      : "Грунт тяжелее: здесь важнее выносливость и характер.";

    const custom = form.mode === "custom";
    $("#customPanel").hidden = !custom;
    const count = form.customIds.length;
    const counter = $("#customCount");
    counter.textContent = `Выбрано: ${count} из 26`;
    counter.classList.toggle("is-bad", custom && count === 0);

    const hint = $("#lineupHint");
    if (form.mode === "core") hint.textContent = "Спе, Сузука, Огури, Тамамо, Гелиос, Руби, Опера и Дото — стартовая восьмёрка.";
    else if (form.mode === "all") hint.textContent = "Все 26 героинь на одной дорожке: дорожки становятся уже, зато зрелищно.";
    else if (count === 0) hint.textContent = "Никого не выбрано — отметьте хотя бы одну бегунью.";
    else hint.textContent = `Свой состав: ${count} ${pluralRu(count, "участница", "участницы", "участниц")}. Порядок выбора = порядок дорожек.`;

    const runBtn = $("#runBtn");
    runBtn.disabled = custom && count === 0;
    const runHint = $("#runHint");
    if (state.result && state.lastRunKey !== formKey()) {
      runHint.textContent = "Настройки изменены — нажмите «▶ Запустить забег», чтобы пересчитать.";
      runHint.classList.add("is-dirty");
    } else {
      runHint.textContent = "Забег считается мгновенно прямо в браузере; смотрите его как трансляцию.";
      runHint.classList.remove("is-dirty");
    }
  }

  /* ------------------------------ render: track ----------------------------- */

  function buildTrack(result) {
    const T = result.telemetry;
    const geo = buildGeometry(T.runners.length);
    state.geo = geo;
    const svg = $("#trackSvg");
    svg.setAttribute("viewBox", `0 0 ${geo.W} ${geo.H}`);
    svg.setAttribute("aria-label", `Схема трека: ${T.runners.length} дорожек, дистанция ${T.distance} метров`);
    svg.innerHTML = "";
    const pal = TRACK_PALETTES[T.surface] ?? TRACK_PALETTES.turf;

    const defs = svgEl("defs", {}, svg);
    const grad = svgEl("linearGradient", { id: "trackBase", x1: "0", y1: "0", x2: "0", y2: "1" }, defs);
    svgEl("stop", { offset: "0%", "stop-color": pal.base }, grad);
    svgEl("stop", { offset: "100%", "stop-color": pal.base2 }, grad);
    const gradIn = svgEl("linearGradient", { id: "infieldBase", x1: "0", y1: "0", x2: "0", y2: "1" }, defs);
    svgEl("stop", { offset: "0%", "stop-color": pal.infield }, gradIn);
    svgEl("stop", { offset: "100%", "stop-color": pal.infield2 }, gradIn);
    const shadow = svgEl("filter", { id: "trackShadow", x: "-12%", y: "-12%", width: "124%", height: "130%" }, defs);
    svgEl("feDropShadow", { dx: "0", dy: "7", stdDeviation: "10", "flood-color": "#000000", "flood-opacity": "0.38" }, shadow);

    // Outer stadium body.
    svgEl("rect", {
      x: geo.cx - geo.outerW, y: geo.cy - geo.outerH, width: geo.outerW * 2, height: geo.outerH * 2,
      rx: geo.outerH, ry: geo.outerH, fill: "url(#trackBase)", filter: "url(#trackShadow)",
    }, svg);

    // Alternating lane bands (stroked stadium outlines centered on lane centerlines).
    for (let i = 0; i < geo.count; i += 1) {
      const hh = geo.ih + (i + 0.5) * geo.laneH;
      const ww = geo.iw + (i + 0.5) * geo.laneH;
      svgEl("rect", {
        x: geo.cx - ww, y: geo.cy - hh, width: ww * 2, height: hh * 2, rx: hh, ry: hh,
        fill: "none", stroke: i % 2 === 0 ? pal.laneA : pal.laneB, "stroke-width": geo.laneH,
      }, svg);
    }
    // Lane dividers and edges.
    for (let k = 0; k <= geo.count; k += 1) {
      const hh = geo.ih + k * geo.laneH;
      const ww = geo.iw + k * geo.laneH;
      const edge = k === 0 || k === geo.count;
      svgEl("rect", {
        x: geo.cx - ww, y: geo.cy - hh, width: ww * 2, height: hh * 2, rx: hh, ry: hh,
        fill: "none", stroke: edge ? pal.edge : pal.divider, "stroke-width": edge ? 2.2 : 1.1,
      }, svg);
    }

    // Infield.
    svgEl("rect", {
      x: geo.cx - geo.iw, y: geo.cy - geo.ih, width: geo.iw * 2, height: geo.ih * 2, rx: geo.ih, ry: geo.ih,
      fill: "url(#infieldBase)",
    }, svg);
    svgEl("rect", {
      x: geo.cx - geo.iw + 8, y: geo.cy - geo.ih + 8, width: geo.iw * 2 - 16, height: Math.max(4, geo.ih * 2 - 16),
      rx: Math.max(2, geo.ih - 8), ry: Math.max(2, geo.ih - 8), fill: "none", stroke: pal.ring,
      "stroke-width": 1.4, "stroke-dasharray": "3 7",
    }, svg);

    if (geo.ih >= 34) {
      const titleSize = clamp(geo.ih * 0.34, 15, 36);
      if (geo.ih >= 62) {
        const t0 = svgEl("text", {
          x: geo.cx, y: geo.cy - geo.ih * 0.5, "text-anchor": "middle", fill: pal.infieldMuted,
          "font-size": 10.5, "font-weight": 700, "letter-spacing": "0.32em", "font-family": "inherit",
        }, svg);
        t0.textContent = "АКАДЕМИЯ · ШИОКАЗЕ";
      }
      const t1 = svgEl("text", {
        x: geo.cx, y: geo.cy + titleSize * 0.16, "text-anchor": "middle", fill: pal.infieldText,
        "font-size": titleSize, "font-weight": 800, "letter-spacing": "0.14em",
        "font-family": "Georgia, 'Times New Roman', serif",
      }, svg);
      t1.textContent = "ТРЭЙСЕН";
      const t2 = svgEl("text", {
        x: geo.cx, y: geo.cy + geo.ih * 0.42, "text-anchor": "middle", fill: pal.infieldMuted,
        "font-size": clamp(geo.ih * 0.17, 10, 16), "font-weight": 700, "letter-spacing": "0.14em", "font-family": "inherit",
      }, svg);
      t2.textContent = `${T.distance} М · ${SURFACE_WORD[T.surface].toUpperCase()}`;
    }

    // Checkered start/finish line across all lanes (end of the home straight).
    const fx = geo.finishX;
    const y0 = geo.cy + geo.ih;
    const rowsN = geo.count * 2;
    const cellH = geo.outerBand / rowsN;
    const cellW = 4;
    for (let r = 0; r < rowsN; r += 1) {
      for (let c = 0; c < 2; c += 1) {
        svgEl("rect", {
          x: fx - cellW + c * cellW, y: y0 + r * cellH, width: cellW, height: cellH + 0.3,
          fill: (r + c) % 2 === 0 ? "#f8fafc" : "#101827", opacity: 0.92,
        }, svg);
      }
    }
    const label = svgEl("text", {
      x: fx, y: y0 + geo.outerBand + 20, "text-anchor": "middle", class: "track-label",
      "font-size": 11, "font-weight": 700, "letter-spacing": "0.12em", fill: pal.edge,
    }, svg);
    label.textContent = "СТАРТ · ФИНИШ";

    // Subtle direction chevrons on the top straight (movement is right → left there).
    const chevY = geo.cy - geo.outerH + 16;
    for (const fx2 of [0.34, 0.5, 0.66]) {
      const cx = geo.W * fx2;
      svgEl("path", {
        d: `M ${cx + 7} ${chevY - 5} L ${cx - 2} ${chevY} L ${cx + 7} ${chevY + 5}`,
        fill: "none", stroke: "rgba(255,255,255,0.34)", "stroke-width": 2.2, "stroke-linecap": "round", "stroke-linejoin": "round",
      }, svg);
    }

    // Markers.
    const layer = svgEl("g", { class: "markers" }, svg);
    state.markers = new Map();
    const showInitials = T.runners.length <= 14 || geo.markerR >= 6.2;
    const showLabels = T.runners.length <= 10;
    for (const r of T.runners) {
      const color = runnerColor(r.id);
      const g = svgEl("g", { class: "marker", "data-id": r.id }, layer);
      const title = svgEl("title", {}, g);
      title.textContent = `${runnerName(r.id)} · ${STYLE_LABELS[r.style] ?? r.style}`;
      const circle = svgEl("circle", { r: geo.markerR, fill: color, stroke: "rgba(8,12,20,0.9)", "stroke-width": 1.6 }, g);
      if (showInitials) {
        const text = svgEl("text", {
          "text-anchor": "middle", y: geo.markerR * 0.34, "font-size": Math.max(6.4, geo.markerR * 0.94),
          "font-weight": 800, fill: contrastInk(color), "pointer-events": "none",
          "font-family": "'Segoe UI', Arial, sans-serif",
        }, g);
        text.textContent = runnerInitials(r.id);
      }
      let labelEl = null;
      if (showLabels) {
        // Labels sit on the free side of the lane: inner half points into the infield,
        // outer half points away from the track, so neighbouring lanes never collide.
        labelEl = svgEl("text", {
          x: 0, y: 0, "text-anchor": "middle", "font-size": 11, "font-weight": 700,
          class: "marker-label", "pointer-events": "none",
        }, g);
        labelEl.textContent = runnerShort(r.id);
      }
      state.markers.set(r.id, { g, circle, label: labelEl, lane: r.lane, inner: r.lane < T.runners.length / 2 });
      const start = lanePoint(geo, r.lane, 0);
      g.setAttribute("transform", `translate(${start.x.toFixed(2)} ${start.y.toFixed(2)})`);
    }
  }

  /* --------------------------- render: leaderboard -------------------------- */

  function buildLeaderboard(result) {
    const T = result.telemetry;
    const board = $("#leaderboard");
    board.innerHTML = "";
    state.rows = new Map();
    state.rankById = new Map();
    state.lastOrderKey = null;

    for (const r of T.runners) {
      const color = runnerColor(r.id);
      const rankEl = h("span", { class: "lb-rank", text: "–" });
      const boost = h("span", { class: "b-boost", title: "Активный навык", hidden: true, text: "⚡" });
      const bDraft = h("span", { class: "b-draft", title: "Драфтинг: экономит силы за спиной соперницы", hidden: true, text: "💨" });
      const stateEl = h("span", { class: "lb-state" });
      const speedVal = h("span", { class: "meter-val", text: "0.0" });
      const speedBar = h("i");
      const energyVal = h("span", { class: "meter-val", text: "100%" });
      const energyBar = h("i");
      const energyWrap = h("span", { class: "bar energy" }, energyBar);
      const rowEl = h("div", {
        class: "lb-row", "data-id": r.id, style: `--c:${color}`,
        title: `${runnerName(r.id)} · ${STYLE_LABELS[r.style] ?? r.style}`,
      },
        rankEl,
        h("div", { class: "lb-main" },
          h("div", { class: "lb-line" },
            h("span", { class: "lb-dot" }),
            h("span", { class: "lb-name", text: runnerName(r.id) }),
            h("span", { class: "lb-badges" }, boost, bDraft),
            stateEl,
          ),
          h("div", { class: "lb-meters" },
            h("span", { class: "meter" }, speedVal, h("span", { class: "bar speed" }, speedBar)),
            h("span", { class: "meter" }, energyVal, energyWrap),
          ),
        ),
      );
      board.appendChild(rowEl);
      state.rows.set(r.id, { id: r.id, el: rowEl, refs: { rankEl, boost, bDraft, stateEl, speedVal, speedBar, energyVal, energyBar, energyWrap } });
    }
    const n = T.runners.length;
    board.style.maxHeight = n > 12 ? "780px" : n > 8 ? "640px" : "";
    $("#leaderboardMeta").textContent = `${n} ${pluralRu(n, "бегунья", "бегуньи", "бегуний")} · ${T.distance} м`;
  }

  /* ------------------------------ render: feed ----------------------------- */

  function buildFeedItemEl(item) {
    const classes = ["feed-item", `role-${item.role}`, `kind-${item.kind}`];
    if (item.phase === "pre") classes.push("is-pre");
    if (item.compact) classes.push("is-compact");
    if (item.kind === "skill" && item.skillType === "unique") classes.push("is-unique");

    const attrs = { class: classes.join(" ") };
    if (item.phase !== "pre") attrs["data-t"] = String(item.t);
    const art = h("article", attrs);

    const stamp = h("time", { class: "feed-stamp", text: item.phase === "pre" ? "старт" : formatTime(item.t) });

    const meta = h("div", { class: "feed-meta" });
    if (item.role === "announcer") {
      meta.append(
        h("span", { class: "feed-ico", text: "📣" }),
        h("span", { class: "feed-speaker", text: item.kind === "finish" ? "Финиш" : "Репортаж" }),
      );
      if (item.kind === "skill") meta.append(h("span", { class: `skill-badge ${item.skillType}`, text: `«${item.skillName}»` }));
    } else if (item.role === "tribune") {
      meta.append(
        h("span", { class: "feed-ico", text: "🎙" }),
        h("span", { class: "feed-speaker", text: item.speakerName }),
        h("span", { class: "feed-role", text: item.kind === "finish" ? "трибуна · финиш" : "трибуна" }),
      );
    } else {
      const color = runnerColor(item.speakerId);
      art.style.setProperty("--c", color);
      art.style.setProperty("--ink", contrastInk(color));
      art.style.setProperty("--c-soft", softColor(color, 0.15));
      meta.append(
        h("span", { class: "feed-avatar", text: runnerInitials(item.speakerId) }),
        h("span", { class: "feed-speaker", text: item.speakerName }),
      );
      if (item.kind === "skill") meta.append(h("span", { class: `skill-badge ${item.skillType}`, text: `✨ «${item.skillName}»` }));
      else meta.append(h("span", { class: "feed-role", text: "мысли" }));
    }

    const text = item.role === "runner" ? `«${item.text}»` : item.text;
    const body = h("div", { class: "feed-body" }, meta, h("p", { class: "feed-text", text }));
    art.append(stamp, body);
    return art;
  }

  function buildFeed(story) {
    const feedEl = $("#feed");
    feedEl.innerHTML = "";
    state.feedEls = [];
    state.feedCursor = 0;
    state.feedStick = true;

    const pre = document.createDocumentFragment();
    for (const item of story.pre) pre.appendChild(buildFeedItemEl(item));
    feedEl.appendChild(pre);

    const frag = document.createDocumentFragment();
    for (const item of story.feed) {
      const node = buildFeedItemEl(item);
      node.classList.add("is-hidden");
      frag.appendChild(node);
      state.feedEls.push({ t: item.t, el: node });
    }
    feedEl.appendChild(frag);
    feedEl.scrollTop = 0;
  }

  function scrollFeedToBottom() {
    const feedEl = $("#feed");
    feedEl.scrollTop = feedEl.scrollHeight;
    state.feedStick = true;
  }

  function syncFeed(clock, full) {
    const items = state.feedEls;
    if (full) {
      let cursor = 0;
      for (const item of items) {
        const show = item.t <= clock + 1e-6;
        item.el.classList.toggle("is-hidden", !show);
        if (show) cursor += 1;
      }
      state.feedCursor = cursor;
      if (clock <= 0.001 || state.feedStick) scrollFeedToBottom();
      return;
    }
    let revealed = false;
    while (state.feedCursor < items.length && items[state.feedCursor].t <= clock + 1e-6) {
      items[state.feedCursor].el.classList.remove("is-hidden");
      state.feedCursor += 1;
      revealed = true;
    }
    if (revealed && state.feedStick) scrollFeedToBottom();
  }

  /* --------------------------- schedule & effects -------------------------- */

  function buildSchedule(result) {
    const T = result.telemetry;
    state.skillEvents = T.events
      .filter((e) => e.type === "skill")
      .map((e) => ({
        t: e.t, runnerId: e.runnerId, skillId: e.skillId, skillName: e.name,
        unique: e.skillType === "unique", color: runnerColor(e.runnerId),
      }))
      .sort((a, b) => a.t - b.t);
    state.skillCursor = 0;

    state.effectsByRunner = new Map();
    const laneOf = new Map(T.runners.map((r, i) => [r.id, i]));
    for (const e of T.events) {
      if (e.type !== "skill") continue;
      const skill = SKILLS.get(e.skillId);
      const effects = skill?.effects ?? [];
      const durations = effects.filter((fx) => typeof fx.duration_m === "number").map((fx) => fx.duration_m);
      const duration = durations.length ? Math.max(...durations) : 0;
      let endT = e.t + 0.6;
      if (duration > 0) {
        const i = laneOf.get(e.runnerId);
        const dist = T.d[i];
        const target = e.dist + duration;
        let lo = 0;
        let hi = dist.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (dist[mid] >= target) hi = mid; else lo = mid + 1;
        }
        endT = Math.max(e.t + 0.2, T.t[lo] ?? e.t + duration / 16);
      }
      const list = state.effectsByRunner.get(e.runnerId) ?? [];
      list.push({ t0: e.t, t1: endT, unique: e.skillType === "unique", skillName: e.name });
      state.effectsByRunner.set(e.runnerId, list);
    }
    state.finishById = new Map(result.results.map((r) => [r.id, r]));
  }

  /* ----------------------------- pulses & toasts --------------------------- */

  const PULSE_CLASSES = ["flash-up", "flash-down", "skill-flash", "marker-pulse"];

  function pulseClass(el, cls, ms) {
    if (!el) return;
    if (!el._pulseTimers) el._pulseTimers = {};
    el.classList.remove(cls);
    // Force a reflow so that the CSS animation restarts.
    void el.getBoundingClientRect();
    el.classList.add(cls);
    clearTimeout(el._pulseTimers[cls]);
    el._pulseTimers[cls] = setTimeout(() => el.classList.remove(cls), ms);
  }

  function clearPulses(el) {
    if (!el) return;
    if (el._pulseTimers) {
      for (const cls of PULSE_CLASSES) {
        clearTimeout(el._pulseTimers[cls]);
        el.classList.remove(cls);
      }
    } else {
      for (const cls of PULSE_CLASSES) el.classList.remove(cls);
    }
  }

  function resetTransient() {
    const layer = $("#toastLayer");
    if (layer) layer.innerHTML = "";
    for (const row of state.rows.values()) clearPulses(row.el);
    for (const marker of state.markers.values()) clearPulses(marker.g);
  }

  function spawnToast(ev) {
    const layer = $("#toastLayer");
    if (!layer) return;
    while (layer.children.length >= 3) layer.firstElementChild.remove();
    const toast = h("div", { class: "toast", style: `--c:${ev.color}` },
      h("span", { class: "toast-dot" }),
      h("span", { class: "toast-name", text: runnerName(ev.runnerId) }),
      h("span", { class: "toast-skill", text: `«${ev.skillName}»` }),
    );
    toast.addEventListener("animationend", () => toast.remove(), { once: true });
    setTimeout(() => toast.remove(), 3400);
    layer.appendChild(toast);
  }

  function showUiToast(text) {
    let node = $("#uiToast");
    if (!node) {
      node = h("div", { id: "uiToast", class: "ui-toast", role: "status" });
      document.body.appendChild(node);
    }
    node.textContent = text;
    node.classList.add("is-visible");
    clearTimeout(node._timer);
    node._timer = setTimeout(() => node.classList.remove("is-visible"), 2800);
  }

  function flashSkill(ev) {
    const row = state.rows.get(ev.runnerId);
    if (row) pulseClass(row.el, "skill-flash", 1150);
    if (!ev.unique) return;
    const marker = state.markers.get(ev.runnerId);
    if (marker) pulseClass(marker.g, "marker-pulse", 900);
    spawnToast(ev);
  }

  function syncSkills(clock, full) {
    const list = state.skillEvents;
    if (full) {
      let cursor = 0;
      while (cursor < list.length && list[cursor].t <= clock + 1e-6) cursor += 1;
      state.skillCursor = cursor;
      return;
    }
    while (state.skillCursor < list.length && list[state.skillCursor].t <= clock + 1e-6) {
      const ev = list[state.skillCursor];
      state.skillCursor += 1;
      flashSkill(ev);
    }
  }

  /* ------------------------------ render loop ------------------------------ */

  function updatePlayButton() {
    const btn = $("#playBtn");
    if (!btn) return;
    const atEnd = Boolean(state.result) && state.clock >= state.duration - 0.001;
    const label = state.playing ? "⏸ Пауза" : atEnd ? "↻ Ещё раз" : "▶ Пуск";
    if (btn.textContent !== label) btn.textContent = label;
    btn.setAttribute("aria-label", state.playing ? "Пауза" : atEnd ? "Повторить забег" : "Запустить воспроизведение");
  }

  function render(clock, opts = {}) {
    const T = state.telemetry;
    if (!T) return;
    const last = T.t.length - 1;
    const idx = clamp(Math.floor((clock + 1e-9) / T.dt), 0, last);
    const next = Math.min(last, idx + 1);
    const span = next > idx ? T.t[next] - T.t[idx] : 0;
    const alpha = span > 0 ? clamp((clock - T.t[idx]) / span, 0, 1) : 0;
    const total = T.distance;

    const live = T.runners.map((r, i) => {
      const draftNow = Boolean((T.dm[idx] >> i) & 1);
      const draftNext = alpha > 0.5 && Boolean((T.dm[next] >> i) & 1);
      return {
        id: r.id,
        lane: i,
        d: lerp(T.d[i][idx], T.d[i][next], alpha),
        v: lerp(T.v[i][idx], T.v[i][next], alpha),
        e: lerp(T.e[i][idx], T.e[i][next], alpha),
        r: T.r[i][alpha >= 0.5 ? next : idx],
        draft: draftNow || draftNext,
      };
    });

    // 1. Markers on the oval.
    for (const x of live) {
      const marker = state.markers.get(x.id);
      if (!marker) continue;
      const s = clamp(x.d / total, 0, 1);
      const p = lanePoint(state.geo, x.lane, s);
      marker.g.setAttribute("transform", `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)})`);
      marker.g.classList.toggle("is-drafting", x.draft && x.d < total);
      if (marker.label) {
        const infield = lanePoint(state.geo, -0.5, s);
        let vx = infield.x - p.x;
        let vy = infield.y - p.y;
        const len = Math.hypot(vx, vy) || 1;
        vx /= len;
        vy /= len;
        const dir = marker.inner ? 1 : -1;
        const off = state.geo.markerR + 5;
        marker.label.setAttribute("x", (dir * vx * off).toFixed(2));
        marker.label.setAttribute("y", (dir * vy * off + 3.9).toFixed(2));
      }
    }

    // 2. Leaderboard order and rows.
    const order = [...live].sort((a, b) => a.r - b.r);
    const orderKey = order.map((x) => x.id).join("|");
    if (orderKey !== state.lastOrderKey) {
      const hadPrevious = state.lastOrderKey !== null;
      if (hadPrevious) {
        for (const x of order) {
          const row = state.rows.get(x.id);
          const prevRank = state.rankById.get(x.id);
          if (!row || prevRank === undefined) continue;
          if (x.r < prevRank) pulseClass(row.el, "flash-up", 950);
          else if (x.r > prevRank) pulseClass(row.el, "flash-down", 800);
        }
      }
      const board = $("#leaderboard");
      for (const x of order) board.appendChild(state.rows.get(x.id).el);
      state.lastOrderKey = orderKey;
      for (const x of order) state.rankById.set(x.id, x.r);
    }

    for (const x of live) {
      const row = state.rows.get(x.id);
      if (!row) continue;
      const R = row.refs;
      const fin = state.finishById.get(x.id);
      const finished = x.d >= total - 1e-6;
      const ePct = clamp(x.e, 0, 100);

      R.rankEl.textContent = String(x.r);
      row.el.classList.toggle("is-leader", x.r === 1);
      row.el.classList.toggle("is-finished", finished);
      R.speedVal.textContent = finished ? "—" : x.v.toFixed(1);
      R.speedBar.style.width = `${((finished ? 0 : clamp(x.v / SPEED_BAR_MAX, 0, 1)) * 100).toFixed(1)}%`;
      R.energyVal.textContent = `${Math.round(ePct)}%`;
      R.energyBar.style.width = `${ePct.toFixed(1)}%`;
      const eCls = ePct < 0.5 ? " is-empty" : ePct < 25 ? " is-low" : ePct < 50 ? " is-mid" : "";
      const energyClass = `bar energy${eCls}`;
      if (R.energyWrap.className !== energyClass) R.energyWrap.className = energyClass;
      const stateText = finished && fin ? `🏁 ${formatTime(fin.time)}` : "";
      if (R.stateEl.textContent !== stateText) R.stateEl.textContent = stateText;

      const active = finished ? [] : (state.effectsByRunner.get(x.id) ?? []).filter((fx) => clock >= fx.t0 && clock <= fx.t1);
      const boostOn = active.length > 0;
      if (R.boost.hidden === boostOn) R.boost.hidden = !boostOn;
      if (boostOn) {
        const title = `Активный навык: ${active.map((fx) => `«${fx.skillName}»`).join(", ")}`;
        if (R.boost.title !== title) R.boost.title = title;
      }
      const draftOn = x.draft && !finished;
      if (R.bDraft.hidden === draftOn) R.bDraft.hidden = !draftOn;
    }

    // 3. Stat strip & transport.
    const leader = order[0];
    const second = order[1];
    const gapM = second ? Math.max(0, leader.d - second.d) : 0;
    const allDone = leader.d >= total - 1e-6 && (!second || second.d >= total - 1e-6);
    const gapText = second ? (allDone ? "—" : `${gapM.toFixed(1)} м`) : "—";
    if (state.statCache.gap !== gapText) {
      state.statCache.gap = gapText;
      $("#statGap").textContent = gapText;
    }
    const leaderKey = `${leader.id}|${leader.d >= total - 1e-6 ? "fin" : "run"}`;
    if (state.statCache.leader !== leaderKey) {
      state.statCache.leader = leaderKey;
      const node = $("#statLeader");
      node.innerHTML = "";
      node.append(
        h("span", { class: "dot", style: `--c:${runnerColor(leader.id)}` }),
        document.createTextNode(`${runnerName(leader.id)}${leader.d >= total - 1e-6 ? " — финиш" : ""}`),
      );
    }
    const leaderFinished = leader.d >= total - 1e-6;
    const fin = state.finishById.get(leader.id);
    const finishText = leaderFinished && fin ? `${runnerName(leader.id)} · ${formatTime(fin.time)}` : "—";
    if (state.statCache.finish !== finishText) {
      state.statCache.finish = finishText;
      $("#statFinish").textContent = finishText;
    }

    $("#clock").textContent = formatTime(clock);
    if (!state.seeking) $("#seek").value = String(Math.round(clamp(clock / state.duration, 0, 1) * 1000));
    const progressText = `${Math.round(Math.min(total, leader.d))} / ${total} м`;
    if (state.statCache.progress !== progressText) {
      state.statCache.progress = progressText;
      $("#progressText").textContent = progressText;
    }

    // 4. Feed and skill pulses (only when time moves forward or jumps).
    const jump = Boolean(opts.full) || clock < state.prevClock - 0.011;
    if (jump) {
      for (const row of state.rows.values()) clearPulses(row.el);
      for (const marker of state.markers.values()) clearPulses(marker.g);
    }
    syncFeed(clock, jump);
    syncSkills(clock, jump);
    state.prevClock = clock;
  }

  function loop(ts) {
    const dtReal = state.lastTs ? Math.min(0.1, (ts - state.lastTs) / 1000) : 0;
    state.lastTs = ts;
    if (state.playing && state.result && !state.seeking) {
      state.clock += dtReal * state.speed;
      if (state.clock >= state.duration) {
        state.clock = state.duration;
        render(state.clock);
        finishRace();
      } else {
        render(state.clock);
      }
    }
    requestAnimationFrame(loop);
  }

  /* ------------------------------- protocol -------------------------------- */

  function buildProtocol() {
    const story = state.story;
    if (!story) return;
    const { finale } = story;
    const race = state.result.race;
    const n = state.result.telemetry.runners.length;
    $("#protocolMeta").textContent = `${race.distance} м · ${SURFACE_WORD[race.surface]} · seed ${race.seed} · ${n} ${pluralRu(n, "участница", "участницы", "участниц")}`;
    $("#protocolHeadline").textContent = finale.headline;

    const podium = $("#podium");
    podium.innerHTML = "";
    const placeLabels = { 1: "🥇 1 место", 2: "🥈 2 место", 3: "🥉 3 место" };
    for (const row of finale.protocol.slice(0, 3)) {
      const color = runnerColor(row.id);
      podium.appendChild(h("article", { class: `podium-card place-${row.place}`, style: `--c:${color}` },
        h("div", { class: "podium-place", text: placeLabels[row.place] ?? `${row.place} место` }),
        h("div", { class: "podium-name" },
          h("span", { class: "cell-dot", style: `--c:${color}` }), " ", row.name),
        h("div", { class: "podium-time", text: row.timeText }),
        h("div", { class: "podium-meta", text: `Отрыв: ${row.gapText} · топ. скорость ${row.topSpeed} м/с · силы ${row.energyLeftPct}%` }),
        row.activated.length
          ? h("div", { class: "podium-skills" }, ...row.activated.map((s) => h("span", {
            class: `skill-badge ${s.unique ? "unique" : "common"}`, title: `Сработал на ${s.at} м`,
            text: `${s.unique ? "★ " : ""}${s.name}`,
          })))
          : null,
        row.quote ? h("p", { class: "podium-quote", text: `«${row.quote}»` }) : null,
      ));
    }

    const table = $("#protocolTable");
    table.innerHTML = "";
    const thead = h("thead", null, h("tr", null,
      h("th", { text: "Место" }), h("th", { text: "Бегунья" }), h("th", { text: "Время" }), h("th", { text: "Отрыв" }),
      h("th", { text: "Топ. скорость" }), h("th", { text: "Силы" }), h("th", { text: "Сработавшие навыки" }),
    ));
    const tbody = h("tbody");
    for (const row of finale.protocol) {
      const color = runnerColor(row.id);
      const skills = row.activated.length
        ? row.activated.map((s) => h("span", {
          class: `skill-badge ${s.unique ? "unique" : "common"}`, title: `Сработал на ${s.at} м`,
          text: `${s.unique ? "★ " : ""}${s.name} · ${s.at} м`,
        }))
        : [h("span", { class: "muted small", text: "—" })];
      tbody.appendChild(h("tr", null,
        h("td", { class: "cell-place", text: String(row.place) }),
        h("td", null, h("span", { class: "cell-name" }, h("span", { class: "cell-dot", style: `--c:${color}` }), row.name)),
        h("td", { class: "cell-num", text: row.timeText }),
        h("td", { class: "cell-num", text: row.gapText }),
        h("td", { class: "cell-num", text: `${row.topSpeed} м/с` }),
        h("td", { class: "cell-num", text: `${row.energyLeftPct}%` }),
        h("td", null, h("div", { class: "cell-skills" }, ...skills)),
      ));
    }
    table.append(thead, tbody);

    const reactions = $("#reactions");
    reactions.innerHTML = "";
    for (const r of finale.reactions) {
      const color = runnerColor(r.id);
      const label = r.kind === "win" ? "🥇 Победительница" : `${r.place} место`;
      reactions.appendChild(h("article", { class: `reaction${r.kind === "win" ? " is-win" : ""}`, style: `--c:${color};--ink:${contrastInk(color)}` },
        h("div", { class: "reaction-head" },
          h("span", { class: "feed-avatar", text: runnerInitials(r.id) }),
          h("span", { text: r.name }),
          h("span", { class: "reaction-place", text: `· ${label}` }),
        ),
        h("p", { class: "reaction-text", text: `«${r.text}»` }),
      ));
    }
  }

  function showProtocol(scroll) {
    buildProtocol();
    const card = $("#protocolCard");
    card.hidden = false;
    if (scroll) {
      setTimeout(() => {
        if (state.finishedShown) card.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 420);
    }
  }

  function hideProtocol() {
    $("#protocolCard").hidden = true;
  }

  function finishRace() {
    state.playing = false;
    state.clock = state.duration;
    if (!state.finishedShown) {
      state.finishedShown = true;
      showProtocol(true);
    }
    updatePlayButton();
  }

  function restartPlayback(autoplay = true) {
    if (!state.result) return;
    state.clock = 0;
    state.prevClock = 0;
    state.finishedShown = false;
    state.seeking = false;
    hideProtocol();
    resetTransient();
    render(0, { full: true });
    state.playing = autoplay;
    updatePlayButton();
  }

  /* -------------------------------- race run ------------------------------- */

  function updateRaceHeader(result, mode) {
    const race = result.race;
    const n = result.telemetry.runners.length;
    const category = CATEGORY_LABELS[race.category] ?? race.category;
    const title = `${category.charAt(0).toUpperCase()}${category.slice(1)} · ${race.distance} м · ${SURFACE_WORD[race.surface]}`;
    $("#raceTitle").textContent = title;
    const lineupLabel = mode === "core"
      ? "стартовая восьмёрка"
      : mode === "all"
        ? "все 26 героинь"
        : `свой состав (${n} ${pluralRu(n, "участница", "участницы", "участниц")})`;
    $("#raceSub").textContent = `seed ${race.seed} · ${lineupLabel} · детерминированный расчёт`;
    $("#clockTotal").textContent = `/ ${formatTime(state.duration)}`;
  }

  function runRace({ ids, distance, surface, seed, mode, statsByRunner, extraSkillsByRunner, autoplay = true }) {
    let result;
    let story;
    try {
      result = simulateRace({ ids, distance, surface, seed, statsByRunner, extraSkillsByRunner, mood: "normal", telemetry: true }, DATA);
      story = buildRaceStory(result, DATA);
    } catch (error) {
      showUiToast(`Не получилось рассчитать забег: ${error.message}`);
      return false;
    }
    state.result = result;
    state.story = story;
    state.telemetry = result.telemetry;
    state.duration = result.telemetry.duration;
    state.clock = 0;
    state.prevClock = 0;
    state.finishedShown = false;
    state.seeking = false;
    state.statCache = { leader: null, gap: null, finish: null, progress: null };
    state.lastRunKey = `${mode}|${ids.join(",")}|${distance}|${surface}|${seed}`;

    buildTrack(result);
    buildLeaderboard(result);
    buildFeed(story);
    buildSchedule(result);
    hideProtocol();
    resetTransient();
    updateRaceHeader(result, mode);

    state.playing = Boolean(autoplay);
    render(0, { full: true });
    updatePlayButton();
    return true;
  }

  /* -------------------------------- training ------------------------------- */

  function forecastLineupFor(characterId) {
    const active = resolveIds(form);
    if (active.length <= 8 && active.includes(characterId)) return active;
    const lineup = [...CORE_IDS];
    if (!lineup.includes(characterId)) lineup[lineup.length - 1] = characterId;
    return lineup;
  }

  function renderTraining(fc) {
    const color = runnerColor(fc.characterId);
    const name = runnerName(fc.characterId);
    const actionLabel = TRAINING_LABELS[fc.action] ?? fc.action;
    const changed = STATS.filter((s) => fc.gained[s] !== 0);
    const sumGain = STATS.reduce((acc, s) => acc + fc.gained[s], 0);

    let subtitle;
    if (fc.action === "rest") {
      subtitle = "Отдых: в прототипе это заглушка — статы не меняются.";
    } else if (changed.length === 0) {
      subtitle = "Стат уже на максимуме: прибавка не изменила значение.";
    } else {
      const stat = changed[0];
      const gradeChange = fc.beforeGrades[stat] !== fc.afterGrades[stat] ? ` · ранг ${fc.beforeGrades[stat]} → ${fc.afterGrades[stat]}` : ` · ранг ${fc.afterGrades[stat]}`;
      subtitle = `${STAT_LABELS[stat]}: ${fc.before[stat]} → ${fc.after[stat]} (+${fc.gained[stat]})${gradeChange}`;
    }

    const statRows = STATS.map((stat) => {
      const before = fc.before[stat];
      const after = fc.after[stat];
      const gain = fc.gained[stat];
      const didChange = gain !== 0;
      return h("div", { class: `stat-row${didChange ? " is-changed" : ""}` },
        h("span", { class: "stat-name", text: STAT_LABELS[stat] }),
        h("span", { class: "v-before", text: String(before) }),
        h("span", { class: "v-arrow", text: didChange ? "→" : "=" }),
        h("span", { class: "v-after", text: String(after) }),
        h("span", { class: `gain${didChange ? "" : " is-zero"}`, text: didChange ? `+${gain}` : "" }),
        h("span", {
          class: `grade grade-${fc.afterGrades[stat]}`,
          title: `Ранг: ${fc.beforeGrades[stat]}${fc.beforeGrades[stat] !== fc.afterGrades[stat] ? ` → ${fc.afterGrades[stat]}` : ""}`,
          text: fc.afterGrades[stat],
        }),
      );
    });

    const metricDefs = [
      { label: "Победы", a: `${fc.baseline.wins}/${fc.samples}`, b: `${fc.forecast.wins}/${fc.samples}`, cmp: fc.forecast.wins - fc.baseline.wins },
      { label: "Подиумы", a: `${fc.baseline.podiums}/${fc.samples}`, b: `${fc.forecast.podiums}/${fc.samples}`, cmp: fc.forecast.podiums - fc.baseline.podiums },
      { label: "Среднее место", a: fc.baseline.avgPlace.toFixed(2), b: fc.forecast.avgPlace.toFixed(2), cmp: fc.baseline.avgPlace - fc.forecast.avgPlace },
      { label: "Лучшее время", a: fc.baseline.bestTimeText, b: fc.forecast.bestTimeText, cmp: fc.baseline.bestTime - fc.forecast.bestTime },
      { label: "Среднее время", a: formatTime(fc.baseline.avgTime), b: formatTime(fc.forecast.avgTime), cmp: fc.baseline.avgTime - fc.forecast.avgTime },
    ];
    const metricRows = metricDefs.map((m) => {
      const verdict = Math.abs(m.cmp) < 1e-9 ? "same" : m.cmp > 0 ? "better" : "worse";
      const label = verdict === "same" ? "=" : verdict === "better" ? "лучше" : "хуже";
      return h("div", { class: "forecast-row" },
        h("span", { class: "f-label", text: m.label }),
        h("span", { class: "f-before", text: m.a }),
        h("span", { class: "f-arrow", text: "→" }),
        h("span", { class: "f-after", text: m.b }),
        h("span", { class: `delta ${verdict}`, text: label }),
      );
    });

    const lineupNames = fc.lineup.map(runnerName).join(", ");
    const caption = `Прогноз: ${fc.samples} заездов подряд, ${fc.distance} м, ${SURFACE_WORD[fc.surface]}, seed ${fc.seed}–${fc.seed + fc.samples - 1}; `
      + `состав: ${lineupNames}. Сравниваются одни и те же заезды до и после тренировки; шанс навыка растёт вместе с мудростью.`;

    const root = $("#trainResult");
    root.innerHTML = "";
    root.append(
      h("div", { class: "train-top" },
        h("span", { class: "train-avatar", style: `--c:${color};--ink:${contrastInk(color)}`, text: runnerInitials(fc.characterId) }),
        h("div", null,
          h("div", { class: "train-title", text: `${name} · ${actionLabel} × ${fc.times}` }),
          h("div", { class: "train-sub", text: subtitle }),
        ),
      ),
      h("div", { class: "train-grid" },
        h("div", { class: "stat-card" }, h("h4", { text: "Статы: было → станет" }), ...statRows),
        h("div", { class: "forecast-card" },
          h("h4", { text: "Прогноз на забегах: было → станет" }),
          ...metricRows,
          h("p", { class: "train-note" }, h("strong", { text: `Суммарная прибавка: +${sumGain}. ` }), caption),
        ),
      ),
    );
  }

  function runForecast() {
    const btn = $("#trainBtn");
    const characterId = $("#trainChar").value;
    const action = $("#trainAction").value;
    const timesRaw = Number($("#trainTimes").value);
    const times = clamp(Number.isFinite(timesRaw) ? Math.trunc(timesRaw) : 1, 1, 8);
    $("#trainTimes").value = String(times);
    const seed = readSeed();
    if (seed === null) {
      showUiToast("Seed должен быть числом");
      return;
    }
    form.seed = seed;
    btn.disabled = true;
    btn.textContent = "Считаю…";
    const run = () => {
      try {
        const fc = forecastTraining({
          characterId, action, times,
          distance: form.distance, surface: form.surface, seed, samples: 5, mood: "normal",
          ids: forecastLineupFor(characterId),
        }, DATA);
        renderTraining(fc);
      } catch (error) {
        $("#trainResult").innerHTML = "";
        $("#trainResult").append(h("p", { class: "muted", text: `Не удалось рассчитать прогноз: ${error.message}` }));
      } finally {
        btn.disabled = false;
        btn.textContent = "Рассчитать прогноз";
      }
    };
    // Let the browser paint the busy state, then compute synchronously.
    setTimeout(run, 30);
  }

  /* --------------------------------- theme --------------------------------- */

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const btn = $("#themeToggle");
    if (btn) btn.textContent = theme === "dark" ? "☀ Светлая тема" : "🌙 Тёмная тема";
  }

  function initTheme() {
    let theme = "dark";
    try {
      const saved = localStorage.getItem("shiokaze-race-theme");
      if (saved === "light" || saved === "dark") theme = saved;
    } catch (error) { /* localStorage may be disabled under file:// */ }
    applyTheme(theme);
    $("#themeToggle").addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
      applyTheme(next);
      try { localStorage.setItem("shiokaze-race-theme", next); } catch (error) { /* ignore */ }
    });
  }

  /* --------------------------------- events -------------------------------- */

  function onRunClick() {
    const seed = readSeed();
    if (seed === null) {
      showUiToast("Seed должен быть целым числом");
      $("#seedInput").focus();
      return;
    }
    form.seed = seed;
    $("#seedInput").value = String(seed);
    const ids = resolveIds(form);
    if (!ids.length) {
      showUiToast("Выберите хотя бы одну бегунью");
      return;
    }
    const ok = runRace({ ids, distance: form.distance, surface: form.surface, seed, mode: form.mode, autoplay: true });
    if (ok) refreshSetup();
  }

  function bindEvents() {
    $("#runBtn").addEventListener("click", onRunClick);
    $("#seedInput").addEventListener("input", () => {
      const seed = readSeed();
      if (seed !== null) { form.seed = seed; refreshSetup(); }
    });
    $("#seedInput").addEventListener("keydown", (event) => {
      if (event.key === "Enter") { event.preventDefault(); onRunClick(); }
    });
    $("#seedDice").addEventListener("click", () => {
      form.seed = 1 + Math.floor(Math.random() * 9999);
      $("#seedInput").value = String(form.seed);
      refreshSetup();
    });
    $("#trainBtn").addEventListener("click", runForecast);
    $("#trainAction").addEventListener("change", () => {
      if ($("#trainAction").value === "rest") $("#trainTimes").value = "1";
    });

    $("#playBtn").addEventListener("click", () => {
      if (!state.result) return;
      if (state.playing) {
        state.playing = false;
        updatePlayButton();
        return;
      }
      if (state.clock >= state.duration - 0.001) {
        restartPlayback(true);
        return;
      }
      state.playing = true;
      updatePlayButton();
    });
    $("#restartBtn").addEventListener("click", () => restartPlayback(true));

    const seek = $("#seek");
    seek.addEventListener("pointerdown", () => {
      if (!state.result) return;
      state.seeking = true;
      state.resumeAfterSeek = state.playing;
      state.playing = false;
      updatePlayButton();
    });
    seek.addEventListener("input", () => {
      if (!state.result) return;
      state.clock = (Number(seek.value) / 1000) * state.duration;
      if (state.clock >= state.duration - 0.001 && !state.playing && !state.seeking) {
        state.clock = state.duration;
        render(state.clock, { full: true });
        finishRace();
        return;
      }
      render(state.clock, { full: true });
      updatePlayButton();
    });
    const endSeek = () => {
      if (!state.result) return;
      const wasSeeking = state.seeking;
      state.seeking = false;
      if (!wasSeeking) return;
      if (state.clock >= state.duration - 0.001) {
        state.clock = state.duration;
        render(state.clock, { full: true });
        finishRace();
      } else if (state.resumeAfterSeek) {
        state.playing = true;
        updatePlayButton();
      }
    };
    seek.addEventListener("pointerup", endSeek);
    seek.addEventListener("pointercancel", endSeek);
    seek.addEventListener("change", endSeek);
    seek.addEventListener("blur", endSeek);

    $("#feed").addEventListener("scroll", () => {
      const el = $("#feed");
      state.feedStick = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    }, { passive: true });
  }

  /* ---------------------------------- init --------------------------------- */

  /*cup-ui*/
  function init() {
    buildSetupControls();
    bindEvents();
    initTheme();
    initCup();
    refreshSetup();
    const ok = runRace({ ids: resolveIds(form), distance: form.distance, surface: form.surface, seed: form.seed, mode: form.mode, autoplay: true });
    if (ok) refreshSetup();
    requestAnimationFrame(loop);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
