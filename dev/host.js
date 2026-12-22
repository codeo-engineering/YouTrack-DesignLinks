/*
 * Copyright 2026 Codeo
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
/**
 * Development only: shows a widget the way YouTrack does. host.html?widget=designs|project&lang=tr&dark=1&sandbox=1
 * sandbox=1 uses the flags that YouTrack sets; without it the tests can look into the frame.
 */
import { createWorld } from './world.js';

const query = new URLSearchParams(location.search);
const widget = query.get('widget') || 'designs';
const dark = query.has('dark');
const base = location.origin;
const main = document.querySelector('main');
document.body.classList.toggle('dark', dark);

const world = (window.world = await createWorld(base, query.has('server2025')));
if (query.has('reader')) world.permissions = ['READ_ISSUE'];
if (query.has('notoken')) world.settings.figmaToken = null;
if (query.has('base')) world.base = query.get('base');
if (query.has('declines')) world.declines = true;
if (query.has('detached')) world.detached = true;
if (query.has('noanswer')) world.figma.noAnswer = 'PKIX path building failed';
const issue = world.addIssue('SHOP-42', 'Pay with a saved card');
if (!query.has('empty')) {
  const link = (entity, url) => { world.request(entity, 'backend/designs/link', { method: 'POST', body: { url } }); world.flush(); };
  const granted = world.permissions;
  world.permissions = ['READ_ISSUE', 'UPDATE_ISSUE'];
  const shop = 'https://www.figma.com/design/ShopAppKey0000000000001/Shop-app';
  link(issue, shop + '?node-id=5-3');
  link(issue, shop + '?node-id=7-1');
  link(issue, 'https://www.figma.com/design/WebsiteKey00000000000002/Website-2027');
  link(issue, 'https://www.figma.com/design/PrivateKey00000000000003/Brand-assets');
  const other = world.addIssue('SHOP-37', 'Sign in with a passkey');
  link(other, shop + '?node-id=9-1');
  const done = world.addIssue('SHOP-12', 'New home page', { isResolved: true });
  link(done, 'https://www.figma.com/design/WebsiteKey00000000000002/Website-2027?node-id=1-2');
  world.permissions = granted;
}
// from now on every answer of Figma takes a moment
world.wait = Number(query.get('figma')) || 60;

const entity = widget === 'project' ? world.project : issue;
const storage = { seen: JSON.stringify({ 'SHOP-42|ShopAppKey0000000000001/5:3': [1, Date.now()] }) };
const frame = document.createElement('iframe');
if (query.has('sandbox')) frame.setAttribute('sandbox', 'allow-scripts allow-downloads allow-top-navigation allow-popups allow-popups-to-escape-sandbox');
frame.allow = 'clipboard-write';
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const tell = (message) => frame.contentWindow.postMessage(message, '*');
// YouTrack 2026.2 does not report the change
const setModal = (isModal) => { frame.classList.toggle('modal', isModal); if (!query.has('old')) tell({ event: 'modal', isModal }); };
// YouTrack hands over only parameters with the prefix app_, without it
const appLocation = () => {
  const params = new URLSearchParams();
  new URLSearchParams(query.get('at') || '').forEach((value, name) => { if (name.startsWith('app_')) params.append(name.slice(4), value); });
  return { pathname: '', search: params.toString(), hash: '' };
};
const methods = {
  fetchApp: async (path, init) => { await wait(Number(query.get('delay')) || 40); return world.request(entity, path, init); },
  fetchYouTrack: async (path, init) => { await wait(Number(query.get('delay')) || 40); return world.rest(path, init); },
  getAppLocation: appLocation,
  enterModalMode: () => setModal(true),
  exitModalMode: () => setModal(false),
  getItem: (key) => storage[key] ?? null,
  setItem: (key, value) => { storage[key] = value; }
};
window.addEventListener('message', async ({ data, source }) => {
  if (source !== frame.contentWindow) return;
  if (data.size) frame.style.height = Math.ceil(data.size) + 'px';
  if (!data.method) return;
  try {
    tell({ id: data.id, value: await methods[data.method](...data.args) });
  } catch (e) {
    // nobody knows what YouTrack makes of an error, so the widgets have to manage with the text alone, too
    tell({ id: data.id, error: e.message, more: query.has('textonly') ? {} : { status: e.status, data: e.data } });
  }
});

const boot = `
  const waiting = {}; let n = 0; let plugin = {};
  const ask = (method) => (...args) => new Promise((resolve, reject) => { n += 1; waiting[n] = { resolve, reject }; parent.postMessage({ id: n, method, args }, '*'); });
  addEventListener('message', ({ data }) => {
    if (data.event === 'modal') return plugin.onModalModeChange && plugin.onModalModeChange({ isModal: data.isModal });
    const w = waiting[data.id]; if (!w) return; delete waiting[data.id];
    data.error ? w.reject(Object.assign(new Error(data.error), data.more)) : w.resolve(data.value);
  });
  window.YTApp = { locale: ${JSON.stringify(query.get('lang') || 'en')}, entity: { id: ${JSON.stringify(issue.id)}, type: 'issue' },
    register: async (p) => { plugin = p || {}; return { fetchApp: ask('fetchApp'), fetchYouTrack: ask('fetchYouTrack'), navigation: { getAppLocation: ask('getAppLocation') }, enterModalMode: ask('enterModalMode'), exitModalMode: ask('exitModalMode'),
      storage: { getItem: ask('getItem'), setItem: ask('setItem') } }; } };
  document.addEventListener('DOMContentLoaded', () => {
    ${dark ? "document.body.classList.add('ring-ui-theme-dark'); document.documentElement.style.colorScheme = 'dark';" : ''}
    new ResizeObserver(() => parent.postMessage({ size: document.documentElement.getBoundingClientRect().height }, '*')).observe(document.body);
  });`;
const folder = `${base}/widgets/${widget}/`;
const html = await (await fetch(folder + 'index.html')).text();
main.classList.add(widget);
frame.srcdoc = html.replace('<head>', `<head><base href="${folder}"><style>body{margin:0;font:13px system-ui;color:var(--ring-text-color)}html{background:${dark ? '#1e1f22' : 'none'}}</style><script>${boot}</` + 'script>');
main.append(frame);
