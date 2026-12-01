#!/usr/bin/env node
/**
 * Applies the test setup to the running Home Assistant container: finishes the
 * onboarding steps, registers the card bundle as a Lovelace resource and writes
 * the storage dashboard from dashboard.json.
 *
 *   node test-ha/setup.mjs [--url http://HOST:8123] [--user test] [--password ...]
 *
 * Needs Node 22 or newer for the global fetch and WebSocket.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const url = arg('url', 'http://172.16.2.11:8123').replace(/\/$/, '');
const user = arg('user', 'test');
const password = arg('password', 'alarmotest123');
const clientId = `${url}/`;
const redirectUri = `${url}/auth/external_callback`;

async function rest(path, { token, method = 'GET', json, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form !== undefined) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(form).toString();
  }
  const response = await fetch(url + path, { method, headers, body });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : {};
}

// A fresh instance has no account at all, and until onboarding has an owner every
// login attempt fails. That step is the only one that cannot be done with a token,
// because it is what makes a token possible.
async function createOwner() {
  let steps;
  try {
    steps = await rest('/api/onboarding');
  } catch {
    return;
  }
  const waiting = Array.isArray(steps)
    ? steps.some((step) => step.step === 'user' && step.done === false)
    : steps.step === 'init';
  if (!waiting) return;
  await rest('/api/onboarding/users', {
    method: 'POST',
    json: { client_id: clientId, username: user, password, name: user, language: 'en' },
  });
  console.log(`onboarding: created the owner ${user}`);
}

async function login() {
  await createOwner();
  const flow = await rest('/auth/login_flow', {
    method: 'POST',
    json: { client_id: clientId, redirect_uri: redirectUri, handler: ['homeassistant', null] },
  });
  const result = await rest(`/auth/login_flow/${flow.flow_id}`, {
    method: 'POST',
    json: { client_id: clientId, username: user, password },
  });
  const token = await rest('/auth/token', {
    method: 'POST',
    form: { grant_type: 'authorization_code', code: result.result, client_id: clientId },
  });
  return token.access_token;
}

async function finishOnboarding(token) {
  let steps;
  try {
    steps = await rest('/api/onboarding', { token });
  } catch {
    console.log('onboarding: already finished');
    return;
  }
  const done = Object.fromEntries(steps.map((step) => [step.step, step.done]));
  for (const step of ['core_config', 'analytics']) {
    if (!done[step]) {
      await rest(`/api/onboarding/${step}`, { token, method: 'POST', json: {} });
      console.log(`onboarding: ${step} done`);
    }
  }
  if (!done.integration) {
    await rest('/api/onboarding/integration', {
      token,
      method: 'POST',
      json: { client_id: clientId, redirect_uri: redirectUri },
    });
    console.log('onboarding: integration done');
  }
}

class Socket {
  constructor(token) {
    this.token = token;
    this.nextId = 1;
    this.pending = new Map();
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(`${url.replace(/^http/, 'ws')}/api/websocket`);
      this.ws.addEventListener('error', () => reject(new Error('websocket failed')));
      this.ws.addEventListener('message', (event) => this.onMessage(event.data, resolve, reject));
    });
  }

  onMessage(raw, resolve, reject) {
    const message = JSON.parse(raw);
    if (message.type === 'auth_required') {
      this.ws.send(JSON.stringify({ type: 'auth', access_token: this.token }));
      return;
    }
    if (message.type === 'auth_ok') {
      resolve();
      return;
    }
    if (message.type === 'auth_invalid') {
      reject(new Error('auth_invalid'));
      return;
    }
    const waiter = this.pending.get(message.id);
    if (!waiter) return;
    this.pending.delete(message.id);
    // A rejected answer belongs to the waiting command, not to connect(): rejecting
    // the connect promise here would leave the command waiting for its timeout.
    if (message.type === 'result') {
      if (message.success === false) waiter.reject(new Error(JSON.stringify(message.error)));
      else waiter.resolve(message.result);
    } else waiter.reject(new Error(`${message.type}: ${JSON.stringify(message)}`));
  }

  command(payload, timeoutMs = 20000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`no answer for ${payload.type}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.ws.send(JSON.stringify({ ...payload, id }));
    });
  }

  close() {
    this.ws.close();
  }
}

// The bundle keeps its name, so the ?v= query is what makes a reload fetch the
// new file. The version in package.json does not move on every card change,
// therefore the query carries a hash of the bundle itself.
function bundleHash() {
  const file = join(here, 'config', 'www', 'ha_alarmo-card-feature', 'ha_alarmo-card-feature.js');
  try {
    return createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12);
  } catch {
    return 'dev';
  }
}

const token = await login();
console.log(`logged in at ${url}`);
await finishOnboarding(token);

const socket = new Socket(token);
await socket.connect();
console.log('websocket: connected');

const resourceUrl = `/local/ha_alarmo-card-feature/ha_alarmo-card-feature.js?v=${bundleHash()}`;
const resources = await socket.command({ type: 'lovelace/resources/list' });
const resource = resources.find((item) => item.url.split('?')[0] === resourceUrl.split('?')[0]);
if (!resource) {
  await socket.command({
    type: 'lovelace/resources/create',
    url: resourceUrl,
    res_type: 'module',
  });
  console.log(`resource: registered ${resourceUrl}`);
} else if (resource.url !== resourceUrl) {
  await socket.command({
    type: 'lovelace/resources/update',
    resource_id: resource.id,
    url: resourceUrl,
    res_type: resource.res_type || 'module',
  });
  console.log(`resource: ${resource.url} -> ${resourceUrl}`);
} else {
  console.log('resource: already registered');
}

// The demo areas the sensors are spread over, so a name composed from area and
// entity says which room a sensor is in. They are looked up by name afterwards,
// because Home Assistant picks the id of a created area itself.
const areas = [
  { name: 'Hall', icon: 'mdi:door-sliding' },
  { name: 'Living Room', icon: 'mdi:sofa' },
  { name: 'Bedroom', icon: 'mdi:bed' },
  { name: 'Garage', icon: 'mdi:garage' },
  { name: 'Office', icon: 'mdi:desk' },
];
const sensorAreas = {
  'alarm_control_panel.alarmo': 'Hall',
  'binary_sensor.front_door': 'Hall',
  'binary_sensor.hall_motion': 'Hall',
  'binary_sensor.living_room_window': 'Living Room',
  'binary_sensor.bedroom_motion': 'Bedroom',
  'binary_sensor.garage_smoke': 'Garage',
  'binary_sensor.office_tamper': 'Office',
};

// Alarmo keeps its own configuration in config/.storage/alarmo.storage, which is
// part of the repository, but Home Assistant only loads the integration once it
// has a config entry, and that entry is not. Its flow asks nothing at all.
async function applyAlarmoEntry() {
  const entries = await rest('/api/config/config_entries/entry', { token });
  if (entries.some((entry) => entry.domain === 'alarmo')) {
    console.log('alarmo: config entry exists');
    return;
  }
  const flow = await rest('/api/config/config_entries/flow', { token, method: 'POST', json: { handler: 'alarmo' } });
  if (flow.type !== 'create_entry') {
    throw new Error(`alarmo: the config flow ended as ${flow.type} (${flow.reason || 'no reason'})`);
  }
  // The alarm panel and its sensors follow once the integration is set up.
  for (let tries = 0; tries < 20; tries += 1) {
    const registry = await socket.command({ type: 'config/entity_registry/list' });
    if (registry.some((entry) => entry.entity_id === 'alarm_control_panel.alarmo')) break;
    await new Promise((done) => setTimeout(done, 1000));
  }
  console.log('alarmo: config entry created');
}

async function applyAreas() {
  const known = await socket.command({ type: 'config/area_registry/list' });
  for (const area of areas) {
    if (known.some((entry) => entry.name === area.name)) continue;
    await socket.command({ type: 'config/area_registry/create', name: area.name, icon: area.icon, aliases: [] });
    console.log(`areas: created ${area.name}`);
  }
  const ids = new Map(
    (await socket.command({ type: 'config/area_registry/list' })).map((entry) => [entry.name, entry.area_id])
  );
  const registry = await socket.command({ type: 'config/entity_registry/list' });
  let moved = 0;
  for (const [entityId, areaName] of Object.entries(sensorAreas)) {
    const areaId = ids.get(areaName);
    if (!areaId) throw new Error(`areas: ${areaName} is missing from the area registry`);
    const entry = registry.find((candidate) => candidate.entity_id === entityId);
    if (!entry || entry.area_id === areaId) continue;
    try {
      await socket.command({ type: 'config/entity_registry/update', entity_id: entityId, area_id: areaId });
      moved += 1;
    } catch (error) {
      // An entity that comes with a device carries no area of its own: the device
      // takes it, and the entity follows.
      if (!entry.device_id || !String(error.message).includes('cannot have an area of its own')) throw error;
      await socket.command({ type: 'config/device_registry/update', device_id: entry.device_id, area_id: areaId });
      moved += 1;
    }
  }
  console.log(moved ? `areas: ${moved} entities assigned` : 'areas: already assigned');
}

// No exit and no entry delay: a mode is armed the moment it is picked, and a
// sensor that went off triggers at once, which keeps the demo predictable and
// the states long enough to photograph.
async function applyAlarmoTiming() {
  // Alarmo registers its own websocket messages while the integration finishes
  // setting up, which on a started container can still be a moment after the
  // alarm entity appeared. Until then `alarmo/areas` is an unknown command.
  let alarmoAreas;
  for (let tries = 0; ; tries += 1) {
    try {
      alarmoAreas = await socket.command({ type: 'alarmo/areas' });
      break;
    } catch (error) {
      if (tries === 30 || !String(error.message).includes('unknown_command')) throw error;
      await new Promise((done) => setTimeout(done, 1000));
    }
  }
  for (const area of Object.values(alarmoAreas || {})) {
    const modes = Object.entries(area.modes || {});
    if (!modes.some(([, settings]) => settings.exit_time !== null || settings.entry_time !== null)) continue;
    const body = {
      area_id: area.area_id,
      modes: Object.fromEntries(modes.map(([mode, settings]) => [mode, { ...settings, exit_time: null, entry_time: null }])),
    };
    await rest('/api/alarmo/area', { token, method: 'POST', json: body });
    console.log(`alarmo: exit and entry time cleared in ${area.name}`);
  }
}

const resourceOnly = process.argv.includes('--resource-only');

if (!resourceOnly) {
  const dashboards = await socket.command({ type: 'lovelace/dashboards/list' });
  const dashboard = dashboards.find((item) => item.url_path === 'alarmo-test');
  if (!dashboard) {
    await socket.command({
      type: 'lovelace/dashboards/create',
      mode: 'storage',
      title: 'Alarmo card test',
      icon: 'mdi:shield-home',
      show_in_sidebar: true,
      require_admin: false,
      url_path: 'alarmo-test',
    });
    console.log('dashboard: created /alarmo-test');
    await new Promise((done) => setTimeout(done, 1500));
  }
  await socket.command({
    type: 'lovelace/config/save',
    url_path: 'alarmo-test',
    config: JSON.parse(readFileSync(join(here, 'dashboard.json'), 'utf8')),
  });
  console.log('dashboard: cards written');
  await applyAlarmoEntry();
  await applyAreas();
  await applyAlarmoTiming();
}

socket.close();
console.log(`open ${url}/alarmo-test`);
