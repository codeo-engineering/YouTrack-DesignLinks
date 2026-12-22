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
 * Issue Links for YouTrack – the part of the plugin that sees the Figma file. ui.js shows it and decides.
 *
 * The plugin sends no requests. New issues and links are made in the YouTrack that people have open in their browser, so
 * it works with every YouTrack that the browser can open: Cloud, Server, behind a VPN, with or without https. The issues of
 * a design come from its Dev resources, where the YouTrack app Design Links puts them.
 *
 * Kept in the file (plugin data): the address of YouTrack and the project, for everybody who uses the plugin in it, and the
 * link to the file when Figma does not tell it. Everybody who can edit the file can change these, so nobody is sent to an
 * address from a file before they have agreed to it.
 * Kept for the person (client storage): settings, the address and project that they entered themselves; choices, which
 * addresses from files they use; links, which links from files they found right.
 */
const MAX_LAYERS = 30;
const MAX_NAMES = 200;
const MAX_KEPT = 100;

let turn = 0;

/** An object with nothing but texts in it: anybody who can edit the file can write anything here. */
function read(key) {
  try {
    const value = JSON.parse(figma.root.getPluginData(key) || 'null');
    if (!value || typeof value !== 'object') return null;
    const texts = {};
    Object.keys(value).forEach((name) => { if (typeof value[name] === 'string') texts[name] = value[name].slice(0, 2000); });
    return texts;
  } catch (e) {
    return null;
  }
}

/** False when the file cannot be written, for example for people who may only view it. */
function write(key, value) {
  try {
    figma.root.setPluginData(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

async function own(key) {
  try {
    return (await figma.clientStorage.getAsync(key)) || null;
  } catch (e) {
    return null;
  }
}

async function keep(key, value) {
  try {
    await figma.clientStorage.setAsync(key, value);
  } catch (e) {
    // then the question comes again
  }
}

/** choices: [[address of YouTrack in a file, 'file' or 'own'], …], the latest first. */
async function choose(base, choice) {
  const others = ((await own('choices')) || []).filter((entry) => entry[0] !== base);
  await keep('choices', [[base, choice]].concat(others).slice(0, MAX_KEPT));
}

/** links: [link + file name, …]. A copy of a file has another name, and a link that somebody replaced is another link. */
const pair = (url) => url + '\n' + figma.root.name;

async function agree(url) {
  const others = ((await own('links')) || []).filter((entry) => entry !== pair(url));
  await keep('links', [pair(url)].concat(others).slice(0, MAX_KEPT));
}

const about = (node) => ({ id: node.id, name: node.name, type: node.type });

async function resourcesOf(node, inside) {
  try {
    const list = await node.getDevResourcesAsync(inside ? { includeChildren: true } : {});
    return list.map((r) => ({ name: String(r.name || ''), url: String(r.url || ''), node: r.nodeId || node.id }));
  } catch (e) {
    // no Dev resources in this plan or for this kind of layer
    return [];
  }
}

/** Dev resources of the layers and, for a single layer, of the frames around it. Without a selection: of the whole page. */
async function linksOf(page, selection) {
  if (!selection.length) return resourcesOf(page, true);
  const nodes = selection.slice(0, MAX_LAYERS);
  if (selection.length === 1) {
    for (let up = selection[0].parent; up && up.type !== 'PAGE' && up.type !== 'DOCUMENT'; up = up.parent) nodes.push(up);
  }
  return (await Promise.all(nodes.map((node) => resourcesOf(node, false)))).flat();
}

async function namesOf(links) {
  const ids = [...new Set(links.map((link) => link.node))].slice(0, MAX_NAMES);
  const names = {};
  await Promise.all(ids.map(async (id) => {
    try {
      const node = await figma.getNodeByIdAsync(id);
      if (node) names[id] = node.name;
    } catch (e) {
      // a layer that is gone has no name
    }
  }));
  return names;
}

/** Tells the UI what is selected at once, and the links as soon as Figma has them. */
async function update() {
  const mine = ++turn;
  const page = figma.currentPage;
  const selection = page.selection;
  figma.ui.postMessage({ type: 'target', page: about(page), total: selection.length, layers: selection.slice(0, MAX_LAYERS).map(about) });
  const links = await linksOf(page, selection);
  const names = await namesOf(links);
  if (mine === turn) figma.ui.postMessage({ type: 'links', links, names });
}

/** saved: true when the settings were written to the file, false when only for the person. */
async function tellFile(saved) {
  const link = read('link');
  const agreed = !!link && !!link.url && ((await own('links')) || []).includes(pair(link.url));
  figma.ui.postMessage({
    type: 'file', name: figma.root.name, key: figma.fileKey || '', link, agreed, shared: read('settings'), own: await own('settings'),
    choices: (await own('choices')) || [], saved
  });
}

const actions = {
  ready: async () => { await tellFile(); await update(); },
  refresh: update,
  /** { base, project, link, own }: link only when Figma does not tell the address of the file. own: the person entered the address. */
  save: async (m) => {
    const settings = { base: String(m.base || ''), project: String(m.project || '') };
    const before = read('settings');
    const saved = write('settings', settings) && (!m.link || write('link', { url: String(m.link), name: figma.root.name }));
    if (m.own) await keep('settings', settings);
    await choose(settings.base, 'file');
    // what the file says stays as it is, so the person's own address has to win
    if (!saved && before && before.base) await choose(before.base, 'own');
    if (m.link) await agree(String(m.link));
    await tellFile(saved);
  },
  /** { base, choice }: use the address of the file, or the person's own one. */
  choose: async ({ base, choice }) => { await choose(String(base), choice === 'file' ? 'file' : 'own'); await tellFile(); },
  /** { url }: the link in the file is right. */
  agree: async ({ url }) => { await agree(String(url)); await tellFile(); },
  open: ({ url }) => { if (/^https?:\/\//i.test(String(url))) figma.openExternal(String(url)); },
  show: async ({ id }) => {
    const node = await figma.getNodeByIdAsync(String(id));
    if (!node || node.type === 'PAGE' || node.type === 'DOCUMENT') return;
    figma.currentPage.selection = [node];
    figma.viewport.scrollAndZoomIntoView([node]);
  }
};

figma.showUI(__html__, { width: 320, height: 480, themeColors: true });
figma.ui.onmessage = async (message) => {
  const action = message && Object.prototype.hasOwnProperty.call(actions, message.type) ? actions[message.type] : null;
  if (!action) return;
  try {
    await action(message);
  } catch (e) {
    figma.ui.postMessage({ type: 'failed', action: message.type });
  }
};
figma.on('selectionchange', update);
figma.on('currentpagechange', update);
