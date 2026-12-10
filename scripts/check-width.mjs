/**
 * Layout check: no screen may be wider than the screen it is on. Starts the dev server, opens the
 * app in a headless Chrome (or Edge) at 360, 412 and 1024 px, light and dark theme, alone and with
 * a partner, and fails when a page scrolls sideways (at every width: the check is per width).
 * Elements that scroll inside their own box (a horizontal list) are fine: only the page width
 * counts. Besides the routes, it opens a workout in progress (resume, the set, the 3-2-1 of a
 * timed set, the couple workout) by seeding the store and clicking, like a user.
 *
 * Usage: `corepack pnpm check:width` (set CHROME=<path> if Chrome or Edge is elsewhere).
 * With `--shots <folder>` it also saves a PNG of every screen at 360 px, light and dark;
 * `--width <px>` checks one width only, `--height <px>` sets the screen height (default 780).
 * Uses only Node (24+: global fetch and WebSocket) and the browser already on the PC.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ONLY_WIDTH = process.argv.includes('--width')
  ? Number(process.argv[process.argv.indexOf('--width') + 1])
  : null;
const WIDTHS = ONLY_WIDTH ? [ONLY_WIDTH] : [360, 412, 1024];
const SHOT_WIDTH = 360;
/** Height of the phone screen; `--height 915` checks a tall one. */
const HEIGHT = process.argv.includes('--height')
  ? Number(process.argv[process.argv.indexOf('--height') + 1])
  : 780;
const shotsAt = process.argv.includes('--shots')
  ? process.argv[process.argv.indexOf('--shots') + 1]
  : null;
if (shotsAt) mkdirSync(shotsAt, { recursive: true });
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
    p.saveFitnessTest({ date: today, push: { variant: 'knees', reps: 10 }, pull: { variant: 'row', reps: 5 },
      chairStand: 12, bridge: 10, plank: { variant: 'floor', seconds: 30 } });
    s.setPairDays([0, 1, 2, 3, 4, 5, 6], me().schedule.days);
  }
  return s.derivePlan(me()).plan.sessions[0].id;
})()`;

/**
 * A workout in progress on the first session: started, and every set before the first timed one
 * (or the last exercise) logged, so the next set on screen is a timed one when there is one.
 * `couple` does the same for the partner. Returns the session id.
 */
const seedWorkout = (couple) => `(async () => {
  const s = await import('/src/store/index.ts');
  const me = () => s.useAppStore.getState().state;
  const plan = s.derivePlan(me()).plan.sessions[0];
  const who = ${couple} ? [s.actions, s.actionsFor('p2')] : [s.actions];
  for (const a of who) {
    a.startWorkout({ kind: 'strength', sessionId: plan.id }, Date.now() - 600000);
    for (const item of plan.items) {
      if (item.prescription.type === 'timed') break;
      for (let i = 0; i < item.sets; i++) a.logSet(plan.id, item.exerciseId, i, item.prescription.reps);
    }
  }
  return plan.id;
})()`;

/**
 * The end of a workout: the sets are logged except the first two of the first exercise (so the
 * rest view, the grid of numbers and the finish screen can be reached by clicking). `couple` does
 * the same for the partner.
 */
const seedLast = (couple) => `(async () => {
  const s = await import('/src/store/index.ts');
  const me = () => s.useAppStore.getState().state;
  const plan = s.derivePlan(me()).plan.sessions[0];
  const who = ${couple} ? [s.actions, s.actionsFor('p2')] : [s.actions];
  for (const a of who) {
    plan.items.forEach((item, index) => {
      const value = item.prescription.type === 'timed' ? item.prescription.seconds : item.prescription.reps;
      for (let i = 0; i < item.sets; i++) a.logSet(plan.id, item.exerciseId, i, index === 0 && i < 2 ? null : value);
    });
  }
  return plan.id;
})()`;

/** The partner has a workout open on the first session and the owner has none (the choice of the owner). */
const seedPartnerOpen = `(async () => {
  const s = await import('/src/store/index.ts');
  const plan = s.derivePlan(s.useAppStore.getState().state).plan.sessions[0];
  s.actionsFor('p2').startWorkout({ kind: 'strength', sessionId: plan.id }, Date.now() - 600000);
  return plan.id;
})()`;

/** Clicks the first button whose text starts with `label` (or is `label`, when exact); false when there is none. */
const clickButton = (label, exact = false) => `(() => {
  const b = [...document.querySelectorAll('button, a')].find((el) => {
    const text = (el.textContent || '').trim();
    return ${exact} ? text === ${JSON.stringify(label)} : text.startsWith(${JSON.stringify(label)});
  });
  if (b) b.click();
  return !!b;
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
  // A word of a heading or a button that the browser had to cut in two ("Allenament" / "o").
  const broken = [];
  for (const el of document.querySelectorAll('h1, h2, h3, button, a')) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      // One line cut by an ellipsis is meant to be cut: only words that wrap count.
      if (getComputedStyle(node.parentElement).whiteSpace === 'nowrap') continue;
      for (const match of node.textContent.matchAll(/[\\p{L}\\p{N}]{4,}/gu)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        if (range.getClientRects().length > 1) broken.push(match[0] + ' in <' + el.tagName.toLowerCase() + ' class="' + el.className + '">');
      }
    }
  }
  // Titles and buttons whose content is cut by a box with overflow hidden (not an ellipsis on purpose).
  const clipped = [];
  const clips = (value) => value === 'hidden' || value === 'clip';
  for (const el of document.querySelectorAll('h1, h2, h3, button, a')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    // Inside a closed <details> nothing is shown.
    const details = el.closest('details');
    if (details && !details.open && !el.closest('summary')) continue;
    const label = () => el.tagName.toLowerCase() + ' "' + (el.textContent || '').trim().slice(0, 40) + '"';
    const own = getComputedStyle(el);
    if (
      (clips(own.overflowX) || clips(own.overflowY)) &&
      own.textOverflow !== 'ellipsis' &&
      (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
    )
      clipped.push(label() + ' (cut by itself)');
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const style = getComputedStyle(p);
      // Inside a list that scrolls, what is out of view is reached by scrolling.
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') break;
      if (!clips(style.overflowX) && !clips(style.overflowY)) continue;
      const box = p.getBoundingClientRect();
      if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1)
        clipped.push(label() + ' (cut by <' + p.tagName.toLowerCase() + ' class="' + p.className + '">)');
      break;
    }
  }
  return {
    width,
    scrollWidth: document.documentElement.scrollWidth,
    out: out.slice(0, 5),
    broken: broken.slice(0, 5),
    clipped: clipped.slice(0, 5),
  };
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
  '#/profilo',
  '#/modifica',
  '#/benvenuto?step=safety',
  '#/benvenuto?step=test',
];
const PAIR_ROUTES = [
  '#/',
  '#/coppia/{S}',
  '#/progress',
  '#/settings',
  '#/profilo',
  '#/partner',
  '#/modifica',
  '#/benvenuto?persona=p2',
];
/** Screens reached by clicking, after the workout was seeded: [hash, ...buttons to click in order]. */
const WORKOUT_STEPS = ['#/allenamento/{S}', 'Riprendi', 'Parti'];
const PAIR_WORKOUT_STEPS = ['#/coppia/{S}', 'Riprendi', 'Parti'];
/**
 * The end of the workout, after `seedLast`: [name, [labels to try], options]. Each step clicks the
 * first label found and measures the screen it leads to; an optional step that is not there is
 * skipped (a rest that did not start), any other missing button is a failure.
 */
const END_STEPS = [
  ['Riprendi', ['Riprendi']],
  ['rest', ['Fatte tutte']],
  ['skip rest', ['Salta'], { optional: true }],
  ['grid', ['Ne ho fatte meno']],
  ['finish', ['1'], { exact: true }],
];
const PAIR_END_STEPS = [
  ['Riprendi', ['Riprendi']],
  ['first set', ['Fatte tutte']],
  ['skip rest 1', ['Salta'], { optional: true }],
  ['partner set', ['Fatte tutte']],
  ['skip rest 2', ['Salta'], { optional: true }],
  ['grid', ['Ne ho fatte meno']],
  ['number', ['1'], { exact: true }],
  ['skip rest 3', ['Salta'], { optional: true }],
  ['finish', ['Fatte tutte']],
];

const fileName = (label) => label.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');

async function measure(label, width, theme) {
  const m = await evaluate(MEASURE);
  if (shotsAt && width === SHOT_WIDTH) {
    const height = await evaluate('document.documentElement.scrollHeight');
    const shot = await send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height: Math.min(height, 5000), scale: 1 },
    });
    writeFileSync(
      join(shotsAt, `${fileName(label)}_${theme}.png`),
      Buffer.from(shot.result.data, 'base64'),
    );
  }
  return m;
}

await send('Page.enable');
let failures = 0;
const report = (label, m) => {
  if (m.scrollWidth > m.width) {
    failures++;
    console.error(
      `FAIL ${label}: page ${m.scrollWidth}px (screen ${m.width}px)\n  ${m.out.join('\n  ')}`,
    );
  } else if (m.broken.length) {
    failures++;
    console.error(`FAIL ${label}: a word is cut in two: ${m.broken.join(', ')}`);
  } else if (m.clipped.length) {
    failures++;
    console.error(`FAIL ${label}: content cut by a box: ${m.clipped.join(', ')}`);
  } else console.log(`ok   ${label}`);
};
for (const width of WIDTHS) {
  for (const theme of ['light', 'dark']) {
    for (const withPartner of [false, true]) {
      await send('Emulation.setDeviceMetricsOverride', {
        width,
        height: HEIGHT,
        deviceScaleFactor: 2,
        mobile: width < 600,
      });
      await send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: theme }],
      });
      // A fresh page each time: a finished workout of the last round must not carry over.
      // The data of the last round is dropped from a page that does not hold the database open.
      await send('Page.navigate', { url: `http://localhost:${PORT}/robots.txt` });
      await sleep(500);
      await evaluate(
        `new Promise((resolve) => { const r = indexedDB.deleteDatabase('tanafit-v2'); r.onsuccess = r.onerror = r.onblocked = () => resolve(true); })`,
      );
      await send('Page.navigate', { url: `http://localhost:${PORT}/#/` });
      await sleep(3000);
      const sessionId = await evaluate(seed(withPartner));
      const who = withPartner ? 'coppia' : 'solo';
      for (const route of withPartner ? PAIR_ROUTES : ROUTES) {
        const hash = route.replace('{S}', sessionId);
        await evaluate(`location.hash = ${JSON.stringify(hash)}`);
        await sleep(1200);
        const label = `${width}px ${theme} ${who} ${hash}`;
        report(label, await measure(`${who}_${hash}`, width, theme));
      }
      // A workout in progress: resume screen, the set (a timed one when the session has one),
      // and the 3-2-1 over it. Seeded in the page, then reached by clicking.
      if (withPartner) {
        // The partner has a workout open and the owner none: the owner is asked what to do with it.
        await evaluate(seedPartnerOpen);
        const alone = `#/allenamento/${sessionId}`;
        await evaluate(`location.hash = ${JSON.stringify(alone)}`);
        await sleep(1200);
        report(
          `${width}px ${theme} ${who} ${alone} (partner workout open)`,
          await measure(`${who}_partner_open_choice`, width, theme),
        );
      }
      await evaluate(seedWorkout(withPartner));
      if (withPartner) {
        // Both workouts open and the owner lands on the solo screen: "Riprendi in coppia" is offered.
        const alone = `#/allenamento/${sessionId}`;
        // Through another page, so that the screen is built again with the workouts open.
        await evaluate(`location.hash = '#/'`);
        await sleep(600);
        await evaluate(`location.hash = ${JSON.stringify(alone)}`);
        await sleep(1200);
        report(
          `${width}px ${theme} ${who} ${alone} (couple workout open)`,
          await measure(`${who}_solo_screen_couple_open`, width, theme),
        );
      }
      const [first, ...clicks] = withPartner ? PAIR_WORKOUT_STEPS : WORKOUT_STEPS;
      const hash = first.replace('{S}', sessionId);
      await evaluate(`location.hash = ${JSON.stringify(hash)}`);
      await sleep(2500);
      report(
        `${width}px ${theme} ${who} ${hash} (workout in progress)`,
        await measure(`${who}_workout_resume`, width, theme),
      );
      for (const label of clicks) {
        const clicked = await evaluate(clickButton(label));
        await sleep(label === 'Parti' ? 1200 : 1000);
        if (!clicked && label !== 'Parti') {
          failures++;
          console.error(
            `FAIL ${width}px ${theme} ${who}: no "${label}" button on the workout screen`,
          );
          break;
        }
        // "Parti" only exists on a timed set: when it is not there, the set screen was measured already.
        if (clicked || label !== 'Parti')
          report(
            `${width}px ${theme} ${who} workout after "${label}"`,
            await measure(`${who}_workout_${label}`, width, theme),
          );
      }
      // The end of the workout: rest view, grid of numbers, finish screen (the workout stays open).
      await evaluate(seedLast(withPartner));
      await evaluate(`location.hash = '#/'`);
      await sleep(600);
      await evaluate(`location.hash = ${JSON.stringify(hash)}`);
      await sleep(2500);
      for (const [name, labels, options = {}] of withPartner ? PAIR_END_STEPS : END_STEPS) {
        let clicked = false;
        for (const label of labels) {
          clicked = await evaluate(clickButton(label, options.exact));
          if (clicked) break;
        }
        await sleep(1000);
        if (!clicked) {
          if (options.optional) continue;
          failures++;
          console.error(
            `FAIL ${width}px ${theme} ${who}: no "${labels[0]}" button at step "${name}"`,
          );
          break;
        }
        report(
          `${width}px ${theme} ${who} end of workout: ${name}`,
          await measure(`${who}_end_${name}`, width, theme),
        );
      }
    }
  }
}
socket.close();
console.log(
  failures ? `${failures} screen(s) wider than the phone.` : 'No screen is wider than the phone.',
);
stop(failures ? 1 : 0);
