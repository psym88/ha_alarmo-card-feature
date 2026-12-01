#!/usr/bin/env node
/**
 * Photographs the test dashboard for the README.
 *
 *   node test-ha/screenshot.mjs <file.png> [--url http://HOST:8123] [--width 1400]
 *       [--demo-cards] [--arm <mode>] [--bypass a,b] [--open a,b]
 *
 * The instance is put in the asked-for state first: every sensor off, the panel
 * disarmed, the sensors that are to be bypassed switched on, the panel armed, and
 * the sensors that are to go off switched on. A sensor open while the panel arms is
 * bypassed by the modes that allow it, while one that opens after arming sets the
 * alarm off.
 *
 * `--demo-cards` narrows the picture to the cards that carry the feature, so the
 * helpers and the sensor list a reader of the README does not need stay out of it.
 *
 * Needs playwright, which is not a dependency of the card.
 */

import { chromium } from 'playwright';

function arg(name, fallback) {
  const equals = process.argv.find((value) => value.startsWith(`--${name}=`));
  if (equals !== undefined) return equals.slice(name.length + 3);
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const target = process.argv[2];
if (!target || target.startsWith('--')) {
  console.error(
    'usage: node test-ha/screenshot.mjs <file.png> [--width 1400] [--demo-cards] [--arm <mode>] [--bypass a,b] [--open a,b]'
  );
  process.exit(2);
}
const base = arg('url', 'http://172.16.2.11:8123').replace(/\/$/, '');
const width = Number(arg('width', 1400));
const demoCards = process.argv.includes('--demo-cards');
const arm = arg('arm', null);
const bypassedSensors = (arg('bypass', '') || '').split(',').filter(Boolean);
const openSensors = (arg('open', '') || '').split(',').filter(Boolean);
const scale = 2;
const alarm = 'alarm_control_panel.alarmo';
const helpers = [
  'input_boolean.test_front_door',
  'input_boolean.test_living_window',
  'input_boolean.test_hall_motion',
  'input_boolean.test_bedroom_motion',
  'input_boolean.test_garage_smoke',
  'input_boolean.test_office_tamper',
];

const clientId = `${base}/`;
const redirectUri = `${base}/auth/external_callback`;
const rest = async (path, options = {}, token) => {
  const response = await fetch(base + path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${path} -> ${response.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : {};
};

const flow = await rest('/auth/login_flow', {
  method: 'POST',
  body: JSON.stringify({ client_id: clientId, redirect_uri: redirectUri, handler: ['homeassistant', null] }),
});
const login = await rest(`/auth/login_flow/${flow.flow_id}`, {
  method: 'POST',
  body: JSON.stringify({ client_id: clientId, username: 'test', password: 'alarmotest123' }),
});
const token = (
  await fetch(`${base}/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: login.result, client_id: clientId }).toString(),
  }).then((response) => response.json())
).access_token;

// Arming and disarming go through Alarmo's own services, the way the card calls
// them: Alarmo's `force` option is what lets a sensor that is already open be
// bypassed instead of refusing the arming.
const alarmoService = (service, data) =>
  rest(`/api/services/alarmo/${service}`, { method: 'POST', body: JSON.stringify(data) }, token);
const alarmoMode = (mode) => {
  const bare = mode.replace(/^armed_/, '');
  return bare === 'custom_bypass' ? 'custom' : bare;
};
const switchTo = (service, entity) =>
  rest(
    `/api/services/input_boolean/${service}`,
    { method: 'POST', body: JSON.stringify({ entity_id: entity }) },
    token
  );
const alarmState = async () => (await rest(`/api/states/${alarm}`, {}, token)).state;

// A known starting point: nothing open, the panel disarmed.
for (const entity of helpers) await switchTo('turn_off', entity);
if ((await alarmState()) !== 'disarmed') await alarmoService('disarm', { entity_id: alarm, code: '1234' });

if (arm) {
  for (const entity of bypassedSensors) await switchTo('turn_on', entity);
  await alarmoService('arm', { entity_id: alarm, mode: alarmoMode(arm), code: '1234', force: true });
  for (const entity of openSensors) await switchTo('turn_on', entity);
  // A sensor that goes off while armed leads to `triggered`, which takes a moment.
  for (let waits = 0; waits < 10; waits += 1) {
    await new Promise((done) => setTimeout(done, 1000));
    if (!openSensors.length || (await alarmState()) === 'triggered') break;
  }
}
console.log(`alarm state: ${await alarmState()}`);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height: 1200 }, deviceScaleFactor: scale });
await page.goto(`${base}/alarmo-test`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1500);
if (await page.locator('input[type="password"]').count()) {
  await page.locator('input').first().fill('test');
  await page.locator('input[type="password"]').fill('alarmotest123');
  await page.locator('input[type="password"]').press('Enter');
  await page.waitForTimeout(4000);
  await page.goto(`${base}/alarmo-test`, { waitUntil: 'domcontentloaded' });
}
await page.waitForSelector('ha_alarmo-card-feature-control', { timeout: 30000 });
await page.waitForTimeout(3500);

// The view is what holds the picture: nothing of the sidebar or the header bar.
const view = page
  .locator('hui-sections-view')
  .or(page.locator('hui-masonry-view'))
  .or(page.locator('hui-view'))
  .first();
const box = await view.evaluate((element) => {
  const rect = element.getBoundingClientRect();
  return { x: rect.x + window.scrollX, y: rect.y + window.scrollY, width: rect.width, height: rect.height };
});
// A viewport as tall as the view, so the page does not scroll while it is shot.
await page.setViewportSize({ width, height: Math.ceil(box.y + box.height) + 8 });
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(500);

let clip = {
  x: Math.max(0, Math.round(box.x)),
  y: Math.max(0, Math.round(box.y)),
  width: Math.round(box.width),
  height: Math.round(box.height),
};

if (demoCards) {
  // A card that carries the feature is one the README is about. The rest of the
  // dashboard is left where it is: the picture is cut to what these cards cover,
  // so their column only, without the heading above it. Nothing is hidden, which
  // means nothing moves and the shot stays what the user sees.
  clip = await page.evaluate((padding) => {
    // The feature is what marks the cards, and it sits behind shadow roots of its
    // own, so it is looked for by walking them and then climbed back up to the
    // card that shows it.
    const features = [];
    const walk = (root) => {
      const featureSelector = 'ha_alarmo-card-feature-control,ha_alarmo-card-feature-messages';
      for (const element of root.querySelectorAll?.(featureSelector) || []) features.push(element);
      for (const element of root.querySelectorAll?.('*') || []) if (element.shadowRoot) walk(element.shadowRoot);
    };
    walk(document);
    const demos = [];
    for (const feature of features) {
      for (let up = feature; up; up = up.assignedSlot || up.parentElement || up.getRootNode?.().host) {
        if (up.tagName === 'HA-CARD') {
          if (!demos.includes(up)) demos.push(up);
          break;
        }
      }
    }
    if (!demos.length) throw new Error('no card carries the feature');
    const rects = demos.map((card) => card.getBoundingClientRect());
    const left = Math.min(...rects.map((rect) => rect.left)) - padding;
    const top = Math.min(...rects.map((rect) => rect.top)) - padding;
    const right = Math.max(...rects.map((rect) => rect.right)) + padding;
    const bottom = Math.max(...rects.map((rect) => rect.bottom)) + padding;
    return {
      x: Math.round(left + window.scrollX),
      y: Math.round(top + window.scrollY),
      width: Math.round(right - left),
      height: Math.round(bottom - top),
      cards: demos.length,
    };
  }, 12);
  console.log(`cards kept: ${clip.cards}`);
}

await page.screenshot({ path: target, clip });
await browser.close();
console.log(`wrote ${target}, ${clip.width * scale}x${clip.height * scale} px`);
