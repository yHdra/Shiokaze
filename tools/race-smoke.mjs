#!/usr/bin/env node
/**
 * Optional headless smoke test for race/index.html.
 *
 * Opens the built demo from file:// in a locally installed Chromium-based browser
 * (Edge / Chrome / Chromium) through the DevTools protocol, without installing any
 * packages, and verifies that:
 *   - the page renders 8 lanes, markers, leaderboard rows and a feed without JS errors;
 *   - playback can be paused, seeked and finished; the protocol appears with 8 rows;
 *   - the "Ещё раз" replay resets the race;
 *   - the training forecast renders 5 stat rows and 5 forecast rows;
 *   - on a 390px viewport there is no horizontal overflow.
 *
 * Usage: node tools/race-smoke.mjs [--browser <path>] [--keep-open]
 * Exit code 0 = passed (or skipped when no browser is found), 1 = failed.
 * Uses only Node.js built-ins (needs global WebSocket, Node 22+).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE_URL = pathToFileURL(join(ROOT, "race", "index.html")).href;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findBrowser() {
  const args = process.argv.slice(2);
  const idx = args.indexOf("--browser");
  if (idx >= 0 && args[idx + 1]) return args[idx + 1];
  if (process.env.RACE_BROWSER) return process.env.RACE_BROWSER;
  const candidates = process.platform === "win32"
    ? [
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
      "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
      "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    ]
    : process.platform === "darwin"
      ? [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
      ]
      : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge"];
  return candidates.find((p) => existsSync(p)) ?? null;
}

const checks = [];
function check(name, condition, detail = "") {
  checks.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? "  ✔" : "  ✖"} ${name}${detail && !condition ? ` — ${detail}` : ""}`);
}

async function main() {
  if (!existsSync(join(ROOT, "race", "index.html"))) {
    console.error("race/index.html не найден. Соберите: node tools/build-race-demo.mjs");
    process.exitCode = 1;
    return;
  }
  if (typeof WebSocket === "undefined") {
    console.error("Нужен Node.js 22+ с глобальным WebSocket. Проверка пропущена.");
    return;
  }
  const browserPath = findBrowser();
  if (!browserPath || !existsSync(browserPath)) {
    console.log("Chromium-браузер (Edge/Chrome) не найден — headless-проверка пропущена. Укажите путь: --browser <path> или RACE_BROWSER.");
    return;
  }

  const port = 9400 + Math.floor(Math.random() * 500);
  const profile = mkdtempSync(join(tmpdir(), "shiokaze-race-smoke-"));
  const proc = spawn(browserPath, [
    "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
    "--hide-scrollbars", "--window-size=1440,1100", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore" });

  const cleanup = () => {
    try { proc.kill(); } catch (error) { /* ignore */ }
    setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch (error) { /* ignore */ } }, 400).unref();
  };

  let ws;
  const pending = new Map();
  const problems = [];
  let nextId = 0;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const waitFor = async (expression, timeoutMs = 8000) => {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      try { if (await evaluate(expression)) return true; } catch (error) { /* navigating */ }
      await sleep(80);
    }
    return false;
  };

  try {
    // Wait for the DevTools endpoint.
    let page = null;
    for (let i = 0; i < 80 && !page; i += 1) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/json/list`);
        const list = await response.json();
        page = list.find((t) => t.type === "page") ?? null;
      } catch (error) { /* not ready yet */ }
      if (!page) await sleep(150);
    }
    if (!page) throw new Error("не удалось подключиться к браузеру по DevTools-протоколу");

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.reject(new Error(JSON.stringify(msg.error))); else p.resolve(msg.result);
      } else if (msg.method === "Runtime.exceptionThrown") {
        problems.push("exception: " + (msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text));
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
        problems.push("console.error: " + msg.params.args.map((a) => a.value ?? a.description).join(" "));
      } else if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
        problems.push("log: " + msg.params.entry.text);
      }
    };
    await send("Runtime.enable");
    await send("Page.enable");
    await send("Log.enable");
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: PAGE_URL });
    const ready = await waitFor("document.readyState === 'complete' && document.querySelectorAll('#leaderboard .lb-row').length > 0");
    check("страница открывается из file:// и рисует интерфейс", ready);
    await sleep(400);

    const initial = await evaluate(`({
      title: document.title, rows: document.querySelectorAll('#leaderboard .lb-row').length,
      markers: document.querySelectorAll('#trackSvg .marker').length,
      feedPre: document.querySelectorAll('#feed .feed-item.is-pre').length,
      clock: document.getElementById('clock').textContent, play: document.getElementById('playBtn').textContent,
      protocolHidden: document.getElementById('protocolCard').hidden, overflow: document.documentElement.scrollWidth - window.innerWidth,
    })`);
    check("стартовая восьмёрка: 8 дорожек, 8 маркеров, 8 строк лидерборда", initial.rows === 8 && initial.markers === 8, JSON.stringify(initial));
    check("предстартовая лента заполнена, протокол скрыт до финиша", initial.feedPre >= 8 && initial.protocolHidden === true);
    check("воспроизведение запускается автоматически", initial.play.includes("Пауза"), initial.play);
    await sleep(700);
    const clockLater = await evaluate("document.getElementById('clock').textContent");
    check("часы забега идут", clockLater !== initial.clock, `${initial.clock} → ${clockLater}`);
    check("на десктопе нет горизонтальной прокрутки", initial.overflow <= 0, `overflow=${initial.overflow}`);

    // Pause, seek to 55%, check the feed and leaderboard at that moment.
    await evaluate("document.getElementById('playBtn').click()");
    await evaluate(`(() => { const s = document.getElementById('seek'); s.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); s.value = '560'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
    await sleep(250);
    const mid = await evaluate(`({
      clock: document.getElementById('clock').textContent,
      playing: document.getElementById('playBtn').textContent,
      visibleFeed: document.querySelectorAll('#feed .feed-item:not(.is-hidden)').length,
      hiddenFeed: document.querySelectorAll('#feed .feed-item.is-hidden').length,
      leader: document.querySelector('#leaderboard .lb-row.is-leader .lb-name')?.textContent ?? '',
      order: Array.from(document.querySelectorAll('#leaderboard .lb-row')).map((r) => r.dataset.id),
    })`);
    check("пауза и перемотка работают", mid.playing.includes("Пуск") && mid.visibleFeed > initial.feedPre && mid.hiddenFeed > 0, JSON.stringify(mid));
    check("в ленте на 55% дистанции видны репортаж и мысли", mid.visibleFeed >= 20 && mid.leader.length > 0);

    // Finish quickly: 8× speed, seek to 99%, play.
    await evaluate("document.querySelector('[data-speed=\"8\"]').click()");
    await evaluate(`(() => { const s = document.getElementById('seek'); s.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); s.value = '990'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); })()`);
    await evaluate("document.getElementById('playBtn').click()");
    const finished = await waitFor("document.getElementById('protocolCard').hidden === false", 8000);
    await sleep(300);
    const end = await evaluate(`({
      clock: document.getElementById('clock').textContent, play: document.getElementById('playBtn').textContent,
      podium: document.querySelectorAll('#podium .podium-card').length,
      rows: document.querySelectorAll('#protocolTable tbody tr').length,
      reactions: document.querySelectorAll('#reactions .reaction').length,
      hiddenFeed: document.querySelectorAll('#feed .feed-item.is-hidden').length,
      feedItems: document.querySelectorAll('#feed .feed-item').length,
      headline: document.getElementById('protocolHeadline').textContent,
      winner: document.querySelector('#protocolTable tbody tr td:nth-child(2)')?.textContent ?? '',
    })`);
    check("забег доигрывается до финиша и показывает протокол", finished && end.rows === 8 && end.podium === 3, JSON.stringify({ finished, rows: end.rows, podium: end.podium }));
    check("в протоколе есть отрыв, навыки и реакции (победитель + проигравшие)", end.reactions >= 4 && end.headline.length > 20 && end.hiddenFeed === 0, JSON.stringify(end));
    check("кнопка после финиша предлагает повтор", end.play.includes("Ещё раз"), end.play);

    // Replay resets the race.
    await evaluate("document.getElementById('playBtn').click()");
    await sleep(500);
    const replay = await evaluate("({ play: document.getElementById('playBtn').textContent, hidden: document.getElementById('protocolCard').hidden, clock: document.getElementById('clock').textContent })");
    check("повтор сбрасывает забег и скрывает протокол", replay.play.includes("Пауза") && replay.hidden === true, JSON.stringify(replay));
    await evaluate("document.getElementById('playBtn').click()");

    // Training forecast.
    await evaluate("document.getElementById('trainBtn').click()");
    const forecastReady = await waitFor("document.querySelectorAll('#trainResult .forecast-row').length === 5", 8000);
    const training = await evaluate("({ stats: document.querySelectorAll('#trainResult .stat-row').length, rows: Array.from(document.querySelectorAll('#trainResult .forecast-row')).map((r) => r.innerText.replace(/\\s+/g, ' ')) })");
    check("панель «Тренировка» считает прибавку и прогноз", forecastReady && training.stats === 5 && training.rows.length === 5, JSON.stringify(training));

    // All 26 and a marathon.
    await evaluate("Array.from(document.querySelectorAll('#lineupChips .chip')).find((b) => b.dataset.mode === 'all').click()");
    await evaluate("Array.from(document.querySelectorAll('#distanceChips .chip')).find((b) => b.dataset.distance === '3600').click()");
    await evaluate("document.getElementById('runBtn').click()");
    await sleep(500);
    const all26 = await evaluate("({ rows: document.querySelectorAll('#leaderboard .lb-row').length, markers: document.querySelectorAll('#trackSvg .marker').length, title: document.getElementById('raceTitle').textContent, total: document.getElementById('clockTotal').textContent })");
    check("режим «Все 26» и марафон 3600 м запускаются", all26.rows === 26 && all26.markers === 26 && /3600/.test(all26.title), JSON.stringify(all26));

    const cup = await evaluate(`(()=>{
      const e=k=>document.getElementById('cup'+k)
      e('').open=true
      e('All').click();e('Train').click();e('Rain').click()
      const delay=e('Start').disabled
      e('Rain').click();e('Start').click()
      return [delay,e('Step').textContent,e('Rank').textContent.length,e('Stats').textContent]
    })()`)
    check("Кубок, перенос, тренировка и зачёт",cup[0]&&cup[1].includes('2 / 4')&&cup[2]>100&&cup[3].includes('Опыт 2'),JSON.stringify(cup))
    const unchanged=await evaluate(`(()=>{
      const before=document.querySelector('#cupRank').textContent
      document.querySelector('#cupArchive button').click()
      return before===document.querySelector('#cupRank').textContent && document.querySelector('#raceTitle').textContent.includes('1200')
    })()`)
    check("Архив воспроизводит этап без начисления очков",unchanged)
    // Mobile viewport.
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await sleep(350);
    const mobile = await evaluate("({ overflow: document.documentElement.scrollWidth - window.innerWidth, width: window.innerWidth })");
    check("на ширине 390px нет горизонтальной прокрутки", mobile.overflow <= 0, JSON.stringify(mobile));

    check("в консоли и на странице нет ошибок JS", problems.length === 0, problems.slice(0, 3).join(" | "));
  } finally {
    try { ws?.close(); } catch (error) { /* ignore */ }
    cleanup();
  }
}

main()
  .catch((error) => {
    console.error("Ошибка headless-проверки:", error.message);
    process.exitCode = 1;
  })
  .finally(() => {
    const failed = checks.filter((c) => !c.ok);
    if (checks.length) {
      console.log(`\nИтог: ${checks.length - failed.length}/${checks.length} проверок пройдено${failed.length ? " — есть ошибки" : ""}.`);
      if (failed.length) process.exitCode = 1;
    }
    // Give the cleanup timer a moment, then exit explicitly (the browser child may keep the loop alive).
    setTimeout(() => process.exit(process.exitCode ?? 0), 600).unref();
  });
