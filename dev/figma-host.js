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
 * no browser objects in code.js, unknown members of `figma` fail, no synchronous access to nodes (documentAccess), nothing can be
 * written but plugin data and the selection, each page has a selection of its own, events come later and several of a kind as one,
 * and messages travel as { pluginMessage }.
 * Messages wait until the page of the plugin has loaded, as in Figma.
 * Query: key (file key, '' for a public plugin), dev (Dev resources as JSON), data, own, dark, lang, devmode, readonly, sandbox,
 * select (ids selected right after the start), slow (ms that messages of the page need), full (the client storage takes nothing),
 * rest (the page reaches the YouTrack of rest.js, https://youtrack.example.com with the token good-token).
 * world.rest.wrong has every request that must not be sent, and that is every request without `rest`.
 */
import { createRest } from './rest.js';

const query = new URLSearchParams(location.search);
const world = (window.world = { opened: [], shown: [], data: JSON.parse(query.get('data') || '{}'), own: JSON.parse(query.get('own') || '{}'),
  dev: JSON.parse(query.get('dev') || '[]'), closed: false, rest: createRest() });
const clone = (value) => JSON.parse(JSON.stringify(value));
const devMode = query.has('devmode');

/** What the page of the plugin gets for fetch(). */
world.fetch = async (address, init) => {
  if (!query.has('rest')) {
    world.rest.wrong.push('asked ' + address);
    console.error('The plugin has sent a request to ' + address);
    throw new TypeError('Failed to fetch');
  }
  // the browser refuses what cannot be sent, for example a token with other letters
  new Request(address, init);
  const { status, text } = await world.rest.fetch(address, init);
  return { status, text: async () => text };
};

/** open: what the plugin may set. */
function strict(target, name, open) {
  return new Proxy(target, {
    get(o, key) { if (!(key in o) && typeof key === 'string' && key !== 'then') throw new Error(`${name}.${key} is not in the Plugin API`); return o[key]; },
    set(o, key, value) { if (key !== open) throw new Error(`${name}.${String(key)} cannot be set`); o[key] = value; return true; }
  });
}

// the plugin gets nodes that it cannot change (all), Figma and people can (raws)
const all = {};
const raws = {};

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
  raws[id] = raw;
  all[id] = strict(raw, type);
  children.forEach((child) => { raws[child.id].parent = all[id]; });
  return all[id];
}

const text = node('5:9', 'Card number', 'TEXT');
const page = node('0:1', 'Checkout', 'PAGE', [node('5:3', 'Payment', 'FRAME', [text]), node('5:4', 'Order summary', 'FRAME'), node('7:1', 'Delivery', 'SECTION')]);
const pages = [page, node('1:1', 'Archive', 'PAGE', [node('9:1', 'Old payment', 'FRAME')])];
for (let i = 0; i < 300; i++) {
  node('8:' + i, 'Screen with a rather long name ' + i, 'FRAME');
  raws['8:' + i].parent = page;
}
const listeners = {};
const due = new Set();
function tellPlugin(type) {
  if (due.has(type)) return;
  due.add(type);
  setTimeout(() => { due.delete(type); (listeners[type] || []).forEach((run) => run()); });
}
const pageOf = (n) => (!n || n.type === 'PAGE' ? n : pageOf(n.parent));
const selected = {};
function select(page, nodes) {
  if (nodes.some((n) => n.type === 'PAGE' || pageOf(n).id !== page.id)) throw new Error('The selection of a page can only include nodes in that page');
  if (devMode && nodes.length > 1) throw new Error('In Dev Mode people select one layer at a time');
  selected[page.id] = nodes;
  if (page.id === current.id) tellPlugin('selectionchange');
}
const views = pages.map((one) => new Proxy(one, {
  get: (o, key) => (key === 'selection' ? Object.freeze([...(selected[o.id] || [])]) : o[key]),
  set(o, key, value) { if (key !== 'selection') throw new Error('read-only'); select(o, value); return true; }
}));
let current = views[0];
raws['0:0'] = { id: '0:0', name: query.get('file') || 'Shop app', type: 'DOCUMENT', children: pages,
  getPluginData: (key) => world.data[key] || '',
  setPluginData: (key, value) => {
    if (typeof value !== 'string') throw new Error('strings only');
    if (query.has('readonly')) throw new Error('You cannot edit this file');
    world.data[key] = value;
  } };
const root = strict(raws['0:0'], 'root');
pages.forEach((one) => { raws[one.id].parent = root; });

let frame;
let waiting = [];
const tell = (pluginMessage) => frame.contentWindow.postMessage({ pluginMessage }, '*');
const ui = strict({
  onmessage: undefined,
  postMessage: (message) => { if (waiting) waiting.push(clone(message)); else tell(clone(message)); },
  resize: () => {}
}, 'figma.ui', 'onmessage');
const figma = strict({
  editorType: devMode ? 'dev' : 'figma', mode: devMode ? 'inspect' : 'default',
  fileKey: query.has('key') ? query.get('key') || undefined : 'ShopAppKey0000000000001',
  root, ui,
  get currentPage() { return current; },
  setCurrentPageAsync: async (target) => { current = views.find((one) => one.id === target.id); tellPlugin('currentpagechange'); tellPlugin('selectionchange'); },
  viewport: strict({ scrollAndZoomIntoView: (nodes) => { world.shown.push(nodes[0].id); } }, 'figma.viewport'),
  clientStorage: strict({ getAsync: async (key) => clone(world.own)[key],
    setAsync: async (key, value) => { if (query.has('full')) throw new Error('The storage is full'); world.own[key] = clone(value); } }, 'figma.clientStorage'),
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
      : { bg: '#fff', 'bg-secondary': '#f5f5f5', 'bg-hover': '#f5f5f5', 'bg-brand': '#0d99ff', 'bg-brand-hover': '#007be5', 'bg-danger-tertiary': '#ffe2e0', text: '#000000e5', 'text-secondary': '#00000080', 'text-onbrand': '#fff', 'text-brand': '#007be5', 'text-danger': '#dc3412', border: '#e6e6e6', 'border-selected': '#0d99ff', 'border-danger-strong': '#dc3412' };
    const style = Object.entries(colors).map(([k, v]) => `--figma-color-${k}:${v}`).join(';');
    const lang = query.get('lang') || 'en';
    const setup = `Object.defineProperty(navigator,'language',{value:'${lang}'});` + (query.has('sandbox') ? '' : 'window.fetch=(address,init)=>parent.world.fetch(address,init);');
    frame.srcdoc = html.replace('<head>', `<head><style id="figma-style">:root{${style}}</style><script>${setup}</` + 'script>');
    frame.addEventListener('load', () => { waiting.forEach(tell); waiting = null; });
    document.body.append(frame);
  }
}, 'figma');

world.select = (ids) => select(current, ids.map((id) => all[id]));
world.rename = (id, name) => { raws[id].name = name; };
/** The page of the plugin starts once more. own, data: what is in the storage of the person and in the file by then. */
world.restart = (own, data) => {
  Object.assign(world, { own, data });
  waiting = [];
  frame.srcdoc = frame.srcdoc;
};
window.addEventListener('message', async ({ data, source }) => {
  if (query.has('slow')) await new Promise((resolve) => { setTimeout(resolve, Number(query.get('slow'))); });
  if (frame && source === frame.contentWindow && data.pluginMessage && figma.ui.onmessage) figma.ui.onmessage(data.pluginMessage, {});
});

const folder = location.origin + '/dist-figma-plugin/';
const [manifest, html] = await Promise.all([fetch(folder + 'manifest.json').then((r) => r.json()), fetch(folder + 'ui.html').then((r) => r.text())]);
const code = await (await fetch(folder + manifest.main)).text();
const hidden = ['window', 'document', 'self', 'globalThis', 'fetch', 'XMLHttpRequest', 'localStorage', 'navigator', 'location', 'URL', 'URLSearchParams',
  'setTimeout', 'setInterval', 'structuredClone', 'crypto'];
new Function('figma', '__html__', ...hidden, code)(figma, html);
if (query.has('select')) world.select(query.get('select').split(','));
