// Screenshot + play-test driver for Neon Harbor Sprint.
// Drives the cached headless Chromium over CDP with Node's built-in WebSocket:
//   node tools/shots.mjs            take the 4 staged screenshots into screenshots/
//   node tools/shots.mjs playtest   drive a full race with real key events and
//                                   report laps, position and finish
// Serves game/ itself on a scratch port; nothing is installed.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '..');
const gameRoot = join(root, 'game');
const CHROME = resolve(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const PORT = 8931;
const DEBUG_PORT = 9333;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

function serve() {
  return new Promise((resolvePromise) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        res.writeHead(400).end('bad request');
        return;
      }
      if (pathname.endsWith('/')) pathname += 'index.html';
      const file = resolve(join(gameRoot, normalize(pathname)));
      if (file !== gameRoot && !file.startsWith(gameRoot + sep)) {
        res.writeHead(403).end('forbidden');
        return;
      }
      try {
        const stats = statSync(file);
        if (!stats.isFile()) throw new Error('not a file');
        res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': stats.size });
        res.end(readFileSync(file));
      } catch {
        res.writeHead(404).end('not found');
      }
    });
    server.listen(PORT, '127.0.0.1', () => resolvePromise(server));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchChrome() {
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--window-size=1280,720',
    '--hide-scrollbars',
    'about:blank',
  ], { stdio: 'ignore' });
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
      if (res.ok) return chrome;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('chromium did not start');
}

async function connectPage() {
  const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolvePromise, reject) => {
    ws.onopen = resolvePromise;
    ws.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (msg) => {
    const data = JSON.parse(msg.data);
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data);
      pending.delete(data.id);
    } else if (data.method) {
      events.push(data);
    }
  };
  const send = (method, params = {}) => new Promise((resolvePromise) => {
    const mid = ++id;
    pending.set(mid, resolvePromise);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const evalJs = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.result?.exceptionDetails) throw new Error(`page error: ${JSON.stringify(res.result.exceptionDetails)}`);
    return res.result?.result?.value;
  };
  return { send, evalJs, events, ws };
}

async function screenshot(page, file) {
  const res = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
  writeFileSync(file, Buffer.from(res.result.data, 'base64'));
  return statSync(file).size;
}

async function takeShots() {
  const server = await serve();
  const chrome = await launchChrome();
  const page = await connectPage();
  try {
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    const shots = [
      ['1-race.jpg', '?shot=race'],
      ['2-start.jpg', '?shot=start'],
      ['3-drift.jpg', '?shot=drift'],
      ['4-finish.jpg', '?shot=finish'],
    ];
    const outDir = join(root, 'screenshots');
    mkdirSync(outDir, { recursive: true });
    for (const [name, query] of shots) {
      await page.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/${query}` });
      // Wait for the staged scene to paint twice and flag ready.
      let ready = false;
      for (let i = 0; i < 100 && !ready; i += 1) {
        await sleep(200);
        ready = await page.evalJs('window.__shotReady === true');
      }
      if (!ready) throw new Error(`${name}: shot never became ready`);
      await sleep(150);
      const bytes = await screenshot(page, join(outDir, name));
      const errors = page.events.filter((e) => e.method === 'Runtime.exceptionThrown' || e.method === 'Log.entryAdded');
      console.log(`${name}: ${bytes} bytes${errors.length ? `  WARNINGS: ${JSON.stringify(errors).slice(0, 300)}` : ''}`);
    }
    // Also confirm the plain page loads with no console errors.
    await page.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
    await sleep(1500);
    const title = await page.evalJs('document.title');
    const errs = page.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    console.log(`plain load: title="${title}" exceptions=${errs.length}`);
  } finally {
    page.ws.close();
    chrome.kill();
    server.close();
  }
}

async function playtest() {
  const server = await serve();
  const chrome = await launchChrome();
  const page = await connectPage();
  try {
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await page.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?autodrive=1` });
    await sleep(1500);
    // Start the race with Enter.
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    const started = Date.now();
    let lastReport = '';
    let finished = false;
    while (Date.now() - started < 300000) {
      await sleep(2000);
      const state = await page.evalJs(`(() => { const r = window.__nhs; if (!r) return null; return { screen: r.screen, phase: r.phase, lap: r.lap, pos: r.position, clock: Math.round(r.race.clock * 10) / 10, speed: Math.round(r.race.player.speed), x: Math.round(r.race.player.x), y: Math.round(r.race.player.y), best: r.race.bestLap, results: r.race.results.length }; })()`);
      if (!state) throw new Error('no __nhs handle on page');
      const report = `t=${((Date.now() - started) / 1000).toFixed(0)}s screen=${state.screen} phase=${state.phase} lap=${state.lap} pos=${state.pos} clock=${state.clock}s speed=${state.speed} at=(${state.x},${state.y})`;
      if (report !== lastReport) {
        console.log(report);
        lastReport = report;
      }
      if (state.screen === 'over' && state.results > 0) {
        finished = true;
        const detail = await page.evalJs(`JSON.stringify(window.__nhs.race.results.map(r => r.place + '. ' + r.name)) + ' time=' + window.__nhs.race.finishTime.toFixed(2) + ' bestLap=' + (window.__nhs.race.bestLap || 0).toFixed(2)`);
        console.log(`FINISHED: ${detail}`);
        break;
      }
    }
    if (!finished) console.log('PLAYTEST: race did not finish within 300s');
    else console.log('PLAYTEST: PASS — race completed, finish line works');
    const bytes = await screenshot(page, '/tmp/playtest-finish.jpg');
    console.log(`playtest screenshot: ${bytes} bytes`);
  } finally {
    page.ws.close();
    chrome.kill();
    server.close();
  }
}

const mode = process.argv[2] ?? 'shots';
if (mode === 'playtest') await playtest();
else await takeShots();
