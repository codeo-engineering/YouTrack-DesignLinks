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
 * Development only: a small YouTrack and a small Figma. The app's own backend files run in it unchanged, so the
 * widgets and the tests use the real endpoints and rules.
 *
 * It is stricter than YouTrack where the rules for apps on JetBrains Marketplace are: a script that changes something, or a
 * rule, must not wait for a request; each run can start one async request, a chain has at most ten steps, and ctx.store takes
 * only simple values and entities.
 */
class FakeSet {
  constructor(list = []) { this.list = [...list]; this.added = this; }
  first() { return this.list[0] || null; }
  forEach(f) { this.list.forEach(f); }
  isEmpty() { return !this.list.length; }
  isNotEmpty() { return !!this.list.length; }
}

export const MINUTE = 60000;
const FILES = ['figma-core', 'figma-api', 'design-sync', 'backend', 'autolink', 'sync'];

export function createFigma(base) {
  const iso = (minutes) => new Date(Date.now() - minutes * MINUTE).toISOString();
  const frame = (id, name, w, h, extra = {}) => ({ id, name, type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: w, height: h }, ...extra });
  const figma = {
    log: [], token: 'good-token', limited: 0, offline: false, dev: [], own: {},
    files: {
      ShopAppKey0000000000001: { name: 'Shop app', version: '10', touched: iso(130), by: 'Ayşe Demir', hue: 215, pages: [
        { id: '0:1', name: 'Checkout', type: 'CANVAS', children: [
          frame('5:3', 'Payment', 390, 844, { lastModified: iso(150) }),
          frame('5:4', 'Order summary', 390, 844, { lastModified: iso(900), devStatus: { type: 'READY_FOR_DEV' } }),
          { ...frame('7:1', 'Delivery', 1300, 900, { lastModified: iso(400), devStatus: { type: 'READY_FOR_DEV' } }), type: 'SECTION', children: [
            frame('7:2', 'Address', 390, 844), frame('7:3', 'Time slot', 390, 844)] }] },
        { id: '0:2', name: 'Account', type: 'CANVAS', children: [frame('9:1', 'Sign in', 1440, 900, { lastModified: iso(5000), devStatus: { type: 'COMPLETED' } }),
          { ...frame('9:9', 'Hidden', 100, 100), visible: false }] }] },
      WebsiteKey00000000000002: { name: 'Website 2027', version: '3', touched: iso(3000), by: 'Jonas Weber', hue: 150, pages: [
        { id: '0:1', name: 'Home', type: 'CANVAS', children: [frame('1:2', 'Home, desktop', 1440, 1024), frame('1:3', 'Home, phone', 390, 844)] }] },
      PrivateKey00000000000003: { name: 'Secret', denied: true, pages: [] }
    }
  };
  const find = (node, id) => (node.id === id ? node : (node.children || []).map((c) => find(c, id)).find(Boolean) || null);
  const cut = (node, depth) => ({ ...node, children: depth > 0 && node.children ? node.children.map((c) => cut(c, depth - 1)) : undefined });
  const picture = (file, name, w, h, scale) => `${base}/dev/picture?w=${w}&h=${h}&hue=${file.hue}&scale=${scale}&name=${encodeURIComponent(name)}`;
  /** The parents of the nodes, and the nodes without children: depth=0 with ids. */
  const path = (node, ids) => {
    if (ids.includes(node.id)) return cut(node, 0);
    const children = (node.children || []).map((c) => path(c, ids)).filter(Boolean);
    return children.length ? { ...node, children } : null;
  };

  figma.request = (method, address, query, headers, payload) => {
    figma.log.push({ method, path: address, query, payload });
    if (figma.offline) throw new Error('connect timed out');
    // { path, code, body }: an answer that is not the usual one
    if (figma.broken && address.includes(figma.broken.path || '')) return figma.broken;
    if (headers['X-Figma-Token'] !== figma.token) return { code: 403, body: { status: 403, err: 'Invalid token' } };
    if (figma.limited) return { code: 429, body: { err: 'Rate limit exceeded' }, headers: [{ name: 'Retry-After', value: String(figma.limited) }] };
    if (address === '/v1/me') return { code: 200, body: { id: '1', handle: 'YouTrack Bot', email: 'bot@example.com' } };
    if (address === '/v1/dev_resources' && method === 'PUT') {
      const r = payload.dev_resources[0];
      const mine = figma.dev.find((d) => d.id === r.id);
      if (!mine) return { code: 200, body: { links_updated: [], errors: [{ id: r.id, error: 'Dev resource not found' }] } };
      Object.assign(mine, r);
      return { code: 200, body: { links_updated: [r.id], errors: [] } };
    }
    if (address === '/v1/dev_resources' && method === 'POST') {
      const r = payload.dev_resources[0];
      if (figma.dev.some((d) => d.url === r.url && d.node_id === r.node_id)) return { code: 200, body: { links_created: [], errors: [{ error: 'Dev resource already exists' }] } };
      const made = { id: 'dev' + (figma.dev.length + 1), ...r };
      figma.dev.push(made);
      return { code: 200, body: { links_created: [made], errors: [] } };
    }
    const m = /^\/v1\/(files|images)\/([^/]+)(\/.*)?$/.exec(address);
    const file = m && Object.prototype.hasOwnProperty.call(figma.files, m[2]) && figma.files[m[2]];
    // the limit of the plan in which the file lives; not for /meta
    if (m && figma.own[m[2]] && (m[1] === 'images' || !m[3])) return { code: 429, body: { err: 'Rate limit exceeded' }, headers: [{ name: 'Retry-After', value: String(figma.own[m[2]]) }] };
    if (!file) return { code: 404, body: { status: 404, err: 'Not found' } };
    if (file.denied) return { code: 403, body: { status: 403, err: 'Forbidden' } };
    const root = { id: '0:0', name: 'Document', type: 'DOCUMENT', children: file.pages };
    const ids = String(query.ids || '').split(',').filter(Boolean);
    if (m[1] === 'images') {
      const images = {};
      ids.forEach((id) => {
        const node = find(root, id);
        const box = node && node.absoluteBoundingBox;
        images[id] = box && !node.hidden ? picture(file, node.name, box.width, box.height, query.scale) : null;
      });
      return { code: 200, body: { err: null, images } };
    }
    if (m[3] === '/meta') return { code: 200, body: { file: { name: file.name, version: file.version, last_touched_at: file.touched, last_touched_by: { handle: file.by }, thumbnail_url: picture(file, file.name, 800, 480, 1) } } };
    if (m[3] === '/nodes') return { code: 200, body: { nodes: Object.fromEntries(ids.map((id) => [id, find(root, id) ? { document: cut(find(root, id), Number(query.depth)) } : null])) } };
    if (m[3] === '/dev_resources') return { code: 200, body: { dev_resources: figma.dev.filter((d) => d.file_key === m[2]) } };
    if (m[3] && method === 'DELETE') {
      const there = figma.dev.some((d) => m[3].endsWith('/' + d.id));
      figma.dev = figma.dev.filter((d) => !m[3].endsWith('/' + d.id));
      return there ? { code: 200, body: '' } : { code: 404, body: { status: 404, err: 'Not found' } };
    }
    if (figma.refuse && query.node_last_modified) return { code: 400, body: { status: 400, err: 'Unknown parameter' } };
    if (ids.length) return { code: 200, body: { name: file.name, document: path(root, ids) || { id: '0:0', children: [] } } };
    return { code: 200, body: { name: file.name, document: cut(root, Number(query.depth)) } };
  };
  return figma;
}

const loaded = {};
const files = (from) => (loaded[from] = loaded[from] || Promise.all([
  fetch(from + '/entity-extensions.json').then((r) => r.json()),
  ...FILES.map((name) => fetch(from + '/' + name + '.js').then((r) => r.text()))]));

/** old: YouTrack Server 2025.3 with its own package. It has no async requests, so scripts wait for every answer. */
export async function createWorld(base, old = false) {
  const [extensions, ...sources] = await files(base + (old ? '/dist-server-2025' : ''));
  const figma = createFigma(base);
  const world = { figma, base: 'https://youtrack.example.com', issues: [], commands: [], settings: { figmaToken: { secret: 'good-token' }, statusField: 'Design status', autoLink: true, backlinks: true }, steps: [], wait: 0 };
  let running = null;

  function properties(type) {
    const declared = Object.keys((extensions.entityTypeExtensions.find((e) => e.entityType === type) || { properties: {} }).properties);
    return new Proxy({}, {
      get(target, name) { if (typeof name === 'string' && !declared.includes(name)) throw new Error('undeclared property ' + name); return target[name] ?? null; },
      set(target, name, value) {
        if (!declared.includes(name)) throw new Error('undeclared property ' + name);
        if (value !== null && typeof value !== 'string') throw new Error(name + ' takes only strings');
        if (running) running.wrote = true;
        target[name] = value;
        return true;
      }
    });
  }

  const values = (world.values = ['Linked', 'Ready for dev', 'Completed']);
  const field = { findValueByName: (name) => (values.includes(name) ? { name } : null), createValue: (name) => { running.wrote = true; values.push(name); return { name }; } };
  world.project = { key: 'SHOP', extensionProperties: properties('Project'), findFieldByName: (name) => (name === 'Design status' && world.hasField !== false ? field : null) };

  world.addIssue = (id, summary, more = {}) => {
    const issue = { id, summary, description: '', url: world.base + '/issue/' + id, project: world.project, isReported: true,
      isResolved: false, becomesReported: false, changed: [], comments: new FakeSet(), editedComments: new FakeSet(), fields: {},
      extensionProperties: properties('Issue'), visible: true, reporter: { login: 'ayse', hasPermission: () => more.trusted !== false }, made: [], old: {}, permittedGroup: null, permittedGroups: new FakeSet(), permittedUsers: new FakeSet(),
      isChanged: (name) => issue.changed.includes(name), oldValue: (name) => issue.old[name] ?? null,
      addComment: (text) => { issue.made.push(text); return { text }; },
      applyCommand: (command) => { world.commands.push([id, command]); }, ...more };
    world.issues.push(issue);
    return issue;
  };

  const modules = {
    '@jetbrains/youtrack-scripting-api/entities': { Issue: { onChange: (rule) => rule, onSchedule: (rule) => rule, findById: (id) => world.issues.find((i) => i.id === id) || null } },
    '@jetbrains/youtrack-scripting-api/search': { search: (project, query, user) => new FakeSet(world.issues.filter((issue) =>
      Object.entries(query.extensionPropertiesQuery || {}).every(([k, v]) => issue.extensionProperties[k] === v) && (!user || issue.visible))) },
    '@jetbrains/youtrack-scripting-api/http': { Connection: class {
      constructor(url) {
        if (url !== 'https://api.figma.com') throw new Error('unexpected host ' + url);
        Object.assign(this, { url, headers: {} });
      }
      // a secret shows only its mask to scripts; the real value goes out with the request
      addHeader(name, value) { this.headers[name] = value && value.secret ? value.secret : value; return this; }
      doSync(method, address, query, payload) {
        if (!old && (running.rule || running.wrote)) throw new Error('waits for a request while something is changed');
        running.waited = true;
        return this.send(method, address, query, payload);
      }
      doAsync(method, address, query, payload, name) {
        if (old) throw new Error('doAsync is not a function');
        if (running.next) throw new Error('only one async call for each run');
        if (!running.functions || !running.functions[name]) throw new Error('no async function ' + name);
        running.next = () => { try { return this.send(method, address, query, payload); } catch (e) { return { code: undefined, headers: [], response: null, exception: { message: e.message } }; } };
        running.name = name;
      }
      send(method, address, query, payload) {
        // what a Server without the certificate of its proxy gets
        if (figma.noAnswer) return { code: 0, headers: [], response: '', exception: { message: figma.noAnswer } };
        const answer = figma.request(method, address, query, this.headers, payload ? JSON.parse(payload) : undefined);
        return { code: answer.code, headers: answer.headers || [], response: typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body) };
      }
    } }
  };
  const quiet = { ...console, warn: (...args) => { (world.warnings = world.warnings || []).push(args.join(' ')); } };
  const load = (name) => {
    if (modules[name]) return modules[name];
    const module = { exports: {} };
    modules[name] = module.exports;
    new Function('require', 'module', 'exports', 'console', sources[FILES.indexOf(name.replace('./', ''))])(load, module, module.exports, quiet);
    return (modules[name] = module.exports);
  };
  world.core = load('./figma-core');
  const { endpoints, asyncFunctions } = load('./backend').httpHandler;
  const change = load('./autolink').rule;
  const schedule = load('./sync').rule;

  world.permissions = ['READ_ISSUE', 'UPDATE_ISSUE', 'CREATE_COMMENT', 'UPDATE_PROJECT'];
  const user = { login: 'nora', hasPermission: (key) => world.permissions.includes(key) };
  const settings = () => Object.assign({ toString: () => '' }, world.settings);

  /** One run of a script, and the async steps after it. They run at once in tests (world.wait = 0). */
  function script(ctx, functions, rule, action, chain = 0) {
    const stored = {};
    const state = { rule, functions, wrote: false, waited: false, next: null };
    const before = running;
    running = state;
    try {
      action({ ...ctx,
        store: old ? undefined : (key, value) => {
          if (value !== null && typeof value === 'object' && !world.issues.includes(value) && value !== world.project) throw new Error('ctx.store takes no objects');
          stored[key] = value;
        } });
      if (!old && state.waited && state.wrote) throw new Error('an endpoint that waits for Figma changed something');
    } finally {
      running = before;
    }
    if (!state.next) return;
    if (chain >= 10) throw new Error('more than ten async steps');
    world.steps.push(() => {
      const response = state.next();
      const load_ = (key) => (key in stored ? stored[key] : null);
      script({ ...ctx, response, load: load_ }, functions, rule, functions[state.name], chain + 1);
    });
    if (world.wait) setTimeout(() => { const step = world.steps.shift(); if (step) step(); }, world.wait);
  }
  world.flush = () => { while (!world.wait && world.steps.length) world.steps.shift()(); };

  /** What host.fetchApp does. entity: an issue, or the project. */
  world.request = (entity, path, init = {}) => {
    const scope = entity === world.project ? 'project' : 'issue';
    const method = init.method || 'GET';
    const endpoint = endpoints.find((e) => e.scope === scope && e.method === method && 'backend/' + e.path === path);
    if (!endpoint) throw Object.assign(new Error('404 ' + path), { status: 404 });
    if (!endpoint.permissions.some((key) => world.permissions.includes(key))) throw Object.assign(new Error('403'), { status: 403 });
    let answer = null;
    const response = { code: 200, json: (value) => { answer = JSON.stringify(value); } };
    script({ [scope]: entity, currentUser: user, settings: settings(), response,
      request: { json: () => JSON.parse(JSON.stringify(init.body || {})), getParameter: (name) => (init.query || {})[name] ?? null }
    }, asyncFunctions, false, endpoint.handle);
    const data = JSON.parse(answer);
    if (response.code >= 400) throw Object.assign(new Error(response.code + ' ' + answer), { status: response.code, data });
    return data;
  };
  /** What host.fetchYouTrack does: some of the REST API, and the endpoints of the app in an issue. */
  world.rest = (path, init = {}) => {
    const fail = (status, text) => { throw Object.assign(new Error(status + ' ' + text), { status }); };
    const view = (i) => ({ idReadable: i.id, summary: i.summary, resolved: i.isResolved ? 1 : null, project: { shortName: 'SHOP', name: 'Web shop' } });
    if (world.down) fail(502, 'Bad Gateway');
    if (path === 'config') return { contextPath: world.base.replace(/^https?:\/\/[^/]+/, '') };
    if (path === 'issues') {
      const query = String((init.query || {}).query || '');
      const text = query.replace(/#Unresolved|sort by: updated desc/g, '');
      if (/:/.test(text.replace(/"[^"]*"/g, ''))) fail(400, 'Bad Request');
      const words = text.replace(/"/g, '').toLowerCase().split(/\s+/).filter(Boolean);
      return world.issues.filter((i) => i.visible && !(query.includes('#Unresolved') && i.isResolved) &&
        words.every((w) => (i.id + ' ' + i.summary).toLowerCase().includes(w))).map(view);
    }
    const [, id, app, rest] = /^issues\/([^/]+)(?:\/extensionEndpoints\/([^/]+)\/(.+))?$/.exec(path) || fail(404, 'Not Found');
    const issue = world.issues.find((i) => i.id.toLowerCase() === decodeURIComponent(id).toLowerCase() && i.visible) || fail(404, 'Not Found');
    if (!app) return view(issue);
    // approvals: how many requests the person approves before declining one
    if (init.method && init.method !== 'GET' && (world.declines || (world.approvals !== undefined && world.approvals-- <= 0))) throw new Error(`The ${init.method} request to "${path}" was declined by user`);
    if (app !== 'design-links' || world.detached) fail(404, 'Not Found');
    return world.request(issue, rest, init);
  };
  world.changed = (issue, change_) => {
    Object.assign(issue, { changed: [], old: {}, becomesReported: false, comments: new FakeSet(), editedComments: new FakeSet() }, change_);
    // as measured on YouTrack 2025.3: while somebody creates an issue, isReported is still false
    issue.isReported = !issue.becomesReported;
    const ctx = { issue, currentUser: user, settings: settings() };
    if (change.guard(ctx)) script(ctx, change.asyncFunctions, true, change.action);
    issue.isReported = true;
  };
  world.comment = (text, groups = [], old = undefined) => new FakeSet([{ text, permittedGroup: null, permittedGroups: new FakeSet(groups), permittedUsers: new FakeSet(),
    isChanged: (name) => name === 'text' && old !== undefined, oldValue: (name) => (name === 'text' && old !== undefined ? old : null) }]);
  world.tick = () => {
    const query = schedule.search({ project: world.project, settings: settings() });
    const ids = (/^issue id: (.+)$/.exec(query) || ['', ''])[1].split(', ').filter(Boolean);
    ids.forEach((id) => script({ issue: world.issues.find((i) => i.id === id), currentUser: { login: 'workflow' }, settings: settings() }, schedule.asyncFunctions, true, schedule.action));
    world.flush();
    return query;
  };
  world.designs = (issue) => world.core.readStore(issue.extensionProperties.fdDesigns);
  /** Makes everything look as if it was checked some minutes ago. */
  world.age = (issue, minutes) => {
    const store = world.designs(issue);
    store.items.forEach((i) => { i.checked -= minutes * MINUTE; i.nodeAt -= minutes * MINUTE; });
    issue.extensionProperties.fdDesigns = JSON.stringify(store);
    const checks = JSON.parse(world.project.extensionProperties.fdChecks || '{}');
    Object.values(checks).forEach((c) => { ['c', 'n', 'w'].forEach((k) => { if (c[k]) c[k] -= minutes * MINUTE; }); });
    world.project.extensionProperties.fdChecks = JSON.stringify(checks);
  };
  return world;
}
