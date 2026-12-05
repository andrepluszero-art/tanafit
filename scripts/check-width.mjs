/**
 * Layout check: no screen may be wider than the phone. Starts the dev server, opens the app in a
 * headless Chrome (or Edge) at 360 px, light and dark theme, alone and with a partner, and fails
 * when a page scrolls sideways. Elements that scroll inside their own box (a horizontal list) are
 * fine: only the page width counts.
 *
 * Usage: `corepack pnpm check:width` (set CHROME=<path> if Chrome or Edge is elsewhere).
 * Uses only Node (24+: global fetch and WebSocket) and the browser already on the PC.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const WIDTHS = [360];
const PORT = 5199;
const DEBUG_PORT = 9333;
const BROWSERS = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const browserPath = BROWSERS.find((path) => existsSync(path));
if (!browserPath) {
  console.error('check:width: Chrome or Edge not found; set CHROME=<path>.');
  process.exit(2);
}

const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort'],
  { stdio: 'ignore' },
);
const profile = mkdtempSync(join(tmpdir(), 'tanafit-width-'));
const browser = spawn(browserPath, [
  '--headless=new',
  `--remote-debugging-port=${DEBUG_PORT}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  'about:blank',
]);

function stop(code) {
  browser.kill();
  server.kill();
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // The browser may still hold the folder for a moment; it is in the temp folder anyway.
  }
  process.exit(code);
}

async function waitFor(check, what) {
  for (let i = 0; i < 100; i++) {
    try {
      const value = await check();
      if (value) return value;
    } catch {
      // not ready yet
    }
    await sleep(200);
  }
  console.error(`check:width: ${what} did not start.`);
  stop(2);
}

await waitFor(() => fetch(`http://localhost:${PORT}/`).then((r) => r.ok), 'the dev server');
const targets = await waitFor(
  () =>
    fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)
      .then((r) => r.json())
      .then((list) => (list.some((t) => t.type === 'page') ? list : null)),
  'the browser',
);
const socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((resolve) => socket.addEventListener('open', resolve));

let nextId = 0;
const pending = new Map();
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++nextId;
    pending.set(id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
async function evaluate(expression) {
  const { result } = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result?.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result?.result?.value;
}

/** Sets up a person who finished the first launch (and a partner when asked); returns a session id. */
const seed = (withPartner) => `(async () => {
  indexedDB.deleteDatabase('tanafit-v2');
  const s = await import('/src/store/index.ts');
  const a = s.actions;
  const me = () => s.useAppStore.getState().state;
  const today = new Date().toISOString().slice(0, 10);
  a.setAgeAndSex(22, 'male');
  a.saveSafety(false, today);
  a.saveFitnessTest({ date: today, push: { variant: 'floor', reps: 20 }, pull: { variant: 'pullup', reps: 5 },
    chairStand: 20, bridge: 15, plank: { variant: 'floor', seconds: 60 } });
  for (let d = 0; d < 7; d++) if (!me().schedule.days.includes(d)) a.toggleTrainingDay(d);
  if (${withPartner}) {
    s.addPartner('Giuliana Maria', today);
    const p = s.actionsFor('p2');
    p.setAgeAndSex(34, 'female');
    p.saveSafety(false, today);
    p.saveFitnessTest({ date: today, push: { variant: 'knee', reps: 10 }, pull: { variant: 'row', reps: 5 },
      chairStand: 12, bridge: 10, plank: { variant: 'floor', seconds: 30 } });
    s.setPairDays([0, 1, 2, 3, 4, 5, 6], me().schedule.days);
  }
  return s.derivePlan(me()).plan.sessions[0].id;
})()`;

/** Page width, and the outermost elements that stick out (only those not inside a scrolling box). */
const MEASURE = `(() => {
  const width = document.documentElement.clientWidth;
  const scrolls = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return p !== document.documentElement && p !== document.body;
    }
    return false;
  };
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || (r.right <= width + 0.5 && r.left >= -0.5) || scrolls(el)) continue;
    const p = el.parentElement.getBoundingClientRect();
    if (p.right > width + 0.5 || p.left < -0.5) continue;
    out.push(el.tagName.toLowerCase() + ' "' + (el.textContent || '').trim().slice(0, 50) + '"');
  }
  return { width, scrollWidth: document.documentElement.scrollWidth, out: out.slice(0, 5) };
})()`;

const ROUTES = [
  '#/',
  '#/session/{S}',
  '#/allenamento/{S}',
  '#/stretching',
  '#/progress',
  '#/body',
  '#/exercises',
  '#/cardio',
  '#/schede',
  '#/settings',
];
const PAIR_ROUTES = ['#/', '#/coppia/{S}', '#/progress', '#/settings', '#/benvenuto?persona=p2'];

await send('Page.enable');
let failures = 0;
for (const width of WIDTHS) {
  for (const theme of ['light', 'dark']) {
    for (const withPartner of [false, true]) {
      await send('Emulation.setDeviceMetricsOverride', {
        width,
        height: 780,
        deviceScaleFactor: 2,
        mobile: true,
      });
      await send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: theme }],
      });
      await send('Page.navigate', { url: `http://localhost:${PORT}/#/` });
      await sleep(3000);
      const sessionId = await evaluate(seed(withPartner));
      for (const route of withPartner ? PAIR_ROUTES : ROUTES) {
        const hash = route.replace('{S}', sessionId);
        await evaluate(`location.hash = ${JSON.stringify(hash)}`);
        await sleep(1200);
        const m = await evaluate(MEASURE);
        const label = `${width}px ${theme} ${withPartner ? 'coppia' : 'solo'} ${hash}`;
        if (m.scrollWidth > m.width) {
          failures++;
          console.error(`FAIL ${label}: page ${m.scrollWidth}px\n  ${m.out.join('\n  ')}`);
        } else console.log(`ok   ${label}`);
      }
    }
  }
}
socket.close();
console.log(
  failures ? `${failures} screen(s) wider than the phone.` : 'No screen is wider than the phone.',
);
stop(failures ? 1 : 0);
