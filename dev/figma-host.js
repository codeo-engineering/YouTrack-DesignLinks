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
 * Development only: a small Figma that runs the built plugin (dist-figma-plugin/) with the rules of the real one that matter:
 * no browser objects in code.js, unknown members of `figma` fail, no synchronous access to nodes (documentAccess), nothing but
 * plugin data can be written in Dev Mode, and messages travel as { pluginMessage }.
 * Messages wait until the page of the plugin has loaded, as in Figma.
 * Query: key (file key, '' for a public plugin), dev (Dev resources as JSON), data, own, dark, lang, devmode, readonly, sandbox,
 * select (ids selected right after the start), slow (ms that messages of the page need).
 */
const query = new URLSearchParams(location.search);
const world = (window.world = { opened: [], shown: [], data: JSON.parse(query.get('data') || '{}'), own: JSON.parse(query.get('own') || '{}'),
  dev: JSON.parse(query.get('dev') || '[]'), closed: false });
const clone = (value) => JSON.parse(JSON.stringify(value));
const devMode = query.has('devmode');

function strict(target, name) {
  return new Proxy(target, {
    get(o, key) { if (!(key in o) && typeof key === 'string' && key !== 'then') throw new Error(`${name}.${key} is not in the Plugin API`); return o[key]; },
    set(o, key, value) { if (!(key in o)) throw new Error(`${name}.${String(key)} cannot be set`); o[key] = value; return true; }
  });
}

function node(id, name, type, children = []) {
  const raw = {
    id, name, type, children, parent: null,
    async getDevResourcesAsync(options) {
      if (options === undefined || typeof options !== 'object') throw new Error('options');
      const ids = [];
      const walk = (n) => { ids.push(n.id); if (options.includeChildren) n.children.forEach(walk); };
      walk(raw);
      await new Promise((resolve) => { setTimeout(resolve, 30); });
      if (query.has('starter')) throw new Error('Dev resources are not available');
      return world.dev.filter((d) => ids.includes(d.node)).map((d) => ({ name: d.name, url: d.url, nodeId: d.node }));
    }
  };
  const self = strict(raw, type);
  children.forEach((child) => { child.parent = self; });
  return self;
}

const text = node('5:9', 'Card number', 'TEXT');
const page = node('0:1', 'Checkout', 'PAGE', [node('5:3', 'Payment', 'FRAME', [text]), node('5:4', 'Order summary', 'FRAME'), node('7:1', 'Delivery', 'SECTION')]);
const all = {};
(function walk(n) { all[n.id] = n; n.children.forEach(walk); })(page);
for (let i = 0; i < 40; i++) all['8:' + i] = node('8:' + i, 'Screen with a rather long name ' + i, 'FRAME');
const listeners = {};
let selection = [];
Object.defineProperty(page, 'selection', { value: null, writable: true, configurable: true });
const current = new Proxy(page, {
  get: (o, key) => (key === 'selection' ? Object.freeze([...selection]) : o[key]),
  set(o, key, value) { if (key !== 'selection') throw new Error('read-only'); world.select(value.map((n) => n.id)); return true; }
});
const root = strict({ id: '0:0', name: query.get('file') || 'Shop app', type: 'DOCUMENT', children: [page],
  getPluginData: (key) => world.data[key] || '',
  setPluginData: (key, value) => {
    if (typeof value !== 'string') throw new Error('strings only');
    if (query.has('readonly')) throw new Error('You cannot edit this file');
    world.data[key] = value;
  } }, 'root');
page.parent = root;

let frame;
let waiting = [];
const tell = (pluginMessage) => frame.contentWindow.postMessage({ pluginMessage }, '*');
const ui = strict({
  onmessage: undefined,
  postMessage: (message) => { if (waiting) waiting.push(clone(message)); else tell(clone(message)); },
  resize: () => {}
}, 'figma.ui');
const figma = strict({
  editorType: devMode ? 'dev' : 'figma', mode: devMode ? 'inspect' : 'default',
  fileKey: query.has('key') ? query.get('key') || undefined : 'ShopAppKey0000000000001',
  root, currentPage: current, ui,
  viewport: strict({ scrollAndZoomIntoView: (nodes) => { world.shown.push(nodes[0].id); } }, 'figma.viewport'),
  clientStorage: strict({ getAsync: async (key) => clone(world.own)[key], setAsync: async (key, value) => { world.own[key] = clone(value); } }, 'figma.clientStorage'),
  getNodeByIdAsync: async (id) => all[id] || null,
  getNodeById: () => { throw new Error('documentAccess: dynamic-page'); },
  openExternal: (url) => { if (typeof url !== 'string') throw new Error('url'); world.opened.push(url); },
  on: (type, run) => { (listeners[type] = listeners[type] || []).push(run); },
  showUI: (html, options) => {
    frame = document.createElement('iframe');
    frame.style.cssText = `width:${options.width}px;height:${options.height}px`;
    if (query.has('sandbox')) frame.setAttribute('sandbox', 'allow-scripts');
    const dark = query.has('dark');
    const colors = dark
      ? { bg: '#2c2c2c', 'bg-secondary': '#383838', 'bg-hover': '#383838', 'bg-brand': '#0c8ce9', text: '#fff', 'text-secondary': '#ffffffb2', 'text-onbrand': '#fff', 'text-brand': '#7cc4f8', 'text-danger': '#fca397', border: '#444', 'border-selected': '#0c8ce9' }
      : { bg: '#fff', 'bg-secondary': '#f5f5f5', 'bg-hover': '#f5f5f5', 'bg-brand': '#0d99ff', text: '#000000e5', 'text-secondary': '#00000080', 'text-onbrand': '#fff', 'text-brand': '#007be5', 'text-danger': '#dc3412', border: '#e6e6e6', 'border-selected': '#0d99ff' };
    const style = Object.entries(colors).map(([k, v]) => `--figma-color-${k}:${v}`).join(';');
    const lang = query.get('lang') || 'en';
    frame.srcdoc = html.replace('<head>', `<head><style id="figma-style">:root{${style}}</style><script>Object.defineProperty(navigator,'language',{value:'${lang}'})</` + 'script>');
    frame.addEventListener('load', () => { waiting.forEach(tell); waiting = null; });
    document.body.append(frame);
  }
}, 'figma');

world.select = (ids) => {
  selection = ids.map((id) => all[id]);
  (listeners.selectionchange || []).forEach((run) => run());
};
world.rename = (id, name) => { (id === '0:0' ? root : all[id]).name = name; };
window.addEventListener('message', async ({ data, source }) => {
  if (query.has('slow')) await new Promise((resolve) => { setTimeout(resolve, Number(query.get('slow'))); });
  if (frame && source === frame.contentWindow && data.pluginMessage && figma.ui.onmessage) figma.ui.onmessage(data.pluginMessage, {});
});

const folder = location.origin + '/dist-figma-plugin/';
const [manifest, html] = await Promise.all([fetch(folder + 'manifest.json').then((r) => r.json()), fetch(folder + 'ui.html').then((r) => r.text())]);
const code = await (await fetch(folder + manifest.main)).text();
const hidden = ['window', 'document', 'self', 'globalThis', 'fetch', 'XMLHttpRequest', 'localStorage', 'navigator', 'location', 'URL', 'URLSearchParams'];
new Function('figma', '__html__', ...hidden, code)(figma, html);
if (query.has('select')) world.select(query.get('select').split(','));
