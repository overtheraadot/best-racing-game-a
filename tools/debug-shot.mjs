// Debug probe: load a ?shot= URL, log every console/exception event, and report
// whether __shotReady appears and how long staging takes.
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '..');
const CHROME = resolve(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome');
const PORT = 8932;
const DEBUG_PORT = 9334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Reuse the shots driver server by importing its serve? Simpler: start serve.mjs.
const server = spawn('node', ['serve.mjs', '--port', String(PORT)], { cwd: root, stdio: 'ignore' });
await sleep(800);
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${DEBUG_PORT}`, '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
for (let i = 0; i < 50; i += 1) {
  try { const r = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`); if (r.ok) break; } catch {}
  await sleep(200);
}
const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0;
const pending = new Map();
ws.onmessage = (msg) => {
  const data = JSON.parse(msg.data);
  if (data.id && pending.has(data.id)) { pending.get(data.id)(data); pending.delete(data.id); }
  else if (data.method === 'Runtime.exceptionThrown') console.log('EXCEPTION:', JSON.stringify(data.params).slice(0, 800));
  else if (data.method === 'Runtime.consoleAPICalled') console.log('CONSOLE:', data.params.type, data.params.args?.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 400));
  else if (data.method === 'Network.loadingFailed') console.log('NETFAIL:', JSON.stringify(data.params).slice(0, 300));
};
const send = (method, params = {}) => new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); });
const evalJs = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) return `EVAL-ERROR: ${JSON.stringify(r.result.exceptionDetails).slice(0, 500)}`;
  return r.result?.result?.value;
};
await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
const query = process.argv[2] ?? '?shot=start';
const t0 = Date.now();
await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/${query}` });
for (let i = 0; i < 150; i += 1) {
  await sleep(200);
  const ready = await evalJs('window.__shotReady === true');
  if (ready === true) { console.log(`READY after ${((Date.now() - t0) / 1000).toFixed(1)}s`); break; }
  if (i % 25 === 24) console.log(`... ${(Date.now() - t0) / 1000}s elapsed, ready=${ready}`);
  if (i === 149) console.log('NEVER READY');
}
console.log('state:', await evalJs(`(() => { const r = window.__nhs; return r ? 'game running' : 'no __nhs (shot mode)'; })()`));
console.log('track length:', await evalJs(`(() => { try { return 'n/a'; } catch (e) { return String(e); } })()`));
ws.close();
chrome.kill();
server.kill();
process.exit(0);
