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
 * only simple values and entities. A script that fails changes nothing.
 *
 * A scheduled rule has one place for everything, as measured on YouTrack 2026.3: an async function that is due while its rule or another of
 * its async functions runs is lost. So the actions of these rules may only start a function that comes later. The clock jumps to the time at
 * which something is due. world.live lets minutes pass in which all rules and functions run at their times: a function of a scheduled rule
 * then needs world.pace.run milliseconds, the search in a project world.pace.search (or the same), and an answer world.pace.answer.
 *
 * Scripts that run at the same time do to each other what was measured on YouTrack 2025.3 and 2026.3: each sees what is stored in extension
 * properties as it was when it began, and of two that write the same property the one that ends last wins. It fails when the other has emptied
 * the property, and when the other has made it, too.
 *
 * YouTrack keeps the result of a search by extension property until such a property is made or removed in an issue. It does not notice that
 * a value has changed, also measured on both versions.
 * A request that nobody answers is no error there: the response has no code, and only its text tells the reason.
 */
class FakeSet {
  constructor(list = []) { Object.assign(this, { list: [...list], added: this, removed: { isNotEmpty: () => false, forEach: () => {} } }); }
  first() { return this.list[0] || null; }
  add(value) { if (!this.list.includes(value)) this.list.push(value); }
  forEach(f) { this.list.forEach(f); }
  find(f) { return this.list.find(f); }
  isEmpty() { return !this.list.length; }
  isNotEmpty() { return !!this.list.length; }
}

export const MINUTE = 60000;
// YouTrack stops a rule that takes longer
const LONGEST_RUN = 3 * MINUTE;
const FILES = ['common', 'web', 'turns', 'paces', 'figma-core', 'figma-api', 'messages', 'status-field', 'automation', 'checks', 'remarks', 'design-sync', 'backend', 'editor', 'autolink', 'sync', 'removed', 'changed', 'automation-rule', 'pull-requests'];
const FIGMA = 'https://api.figma.com';

export function createFigma(base) {
  const iso = (minutes) => new Date(Date.now() - minutes * MINUTE).toISOString();
  const frame = (id, name, w, h, extra = {}) => ({ id, name, type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: w, height: h }, ...extra });
  const figma = {
    log: [], token: 'good-token', token2: 'second-token', limited: 0, offline: false, dev: [], own: {},
    files: {
      ShopAppKey0000000000001: { name: 'Shop app', version: '10', touched: iso(130), by: 'Ayşe Demir', hue: 215, comments: [
        { id: '901', message: 'Can we show the last four digits?', user: { handle: 'Jonas Weber' }, created_at: iso(300), client_meta: { node_id: '5:32', node_offset: { x: 171, y: 100 } } },
        { id: '902', message: 'Yes, they are part of the answer.', user: { handle: 'Ayşe Demir' }, created_at: iso(240), parent_id: '901', client_meta: null },
        { id: '903', message: 'The button needs more contrast.\nSee the guidelines.', user: { handle: 'Maya Patel' }, created_at: iso(100), client_meta: { node_id: '5:3', node_offset: { x: 195, y: 786 } } },
        { id: '904', message: 'Done', user: { handle: 'Maya Patel' }, created_at: iso(500), resolved_at: iso(400), client_meta: { node_id: '5:3', node_offset: { x: 10, y: 10 } } },
        { id: '905', message: 'Another frame', user: { handle: 'Maya Patel' }, created_at: iso(90), client_meta: { node_id: '5:4', node_offset: { x: 10, y: 10 } } }], pages: [
        { id: '0:1', name: 'Checkout', type: 'CANVAS', children: [
          frame('5:3', 'Payment', 390, 844, { lastModified: iso(150), children: [
            { id: '5:31', name: 'Pay button', type: 'FRAME', absoluteBoundingBox: { x: 24, y: 760, width: 342, height: 52 }, cornerRadius: 8,
              fills: [{ type: 'SOLID', color: { r: 0.2, g: 0.4, b: 1, a: 1 } }], annotations: [{ label: 'Disabled until a card is chosen', properties: [{ type: 'height' }, { type: 'fills' }] }] },
            { id: '5:32', name: 'Card list', type: 'FRAME', absoluteBoundingBox: { x: 24, y: 120, width: 342, height: 400 } }] }),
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
  const cut = (node, depth) => node && ({ ...node, children: depth > 0 && node.children ? node.children.map((c) => cut(c, depth - 1)) : undefined });
  // figma.slow: how many seconds the browser waits for pictures, by their scale. The real server sends a few hundred kilobytes a second
  // figma.blocked(scale): addresses of pictures that do not work
  const picture = (file, name, w, h, scale) => (figma.blocked && figma.blocked(Number(scale)) ? 'http://127.0.0.1:9/' + encodeURIComponent(name) : `${base}/dev/picture?w=${w}&h=${h}&hue=${file.hue}&scale=${scale}&name=${encodeURIComponent(name)}${figma.slow && figma.slow[scale] ? '&wait=' + figma.slow[scale] : ''}`);
  /** The parents of the nodes, and the nodes with so many levels of children. */
  const path = (node, ids, depth) => {
    if (ids.includes(node.id)) return cut(node, depth);
    const children = (node.children || []).map((c) => path(c, ids, depth)).filter(Boolean);
    return children.length ? { ...node, children } : null;
  };

  figma.request = (method, address, query, headers, payload) => {
    figma.log.push({ method, path: address, query, payload });
    if (figma.offline) throw new Error('connect timed out');
    // { path, code, body }: an answer that is not the usual one
    if (figma.broken && address.includes(figma.broken.path || '')) return figma.broken;
    // people have two accounts: the second one opens only files with `second`
    const isSecond = headers['X-Figma-Token'] === figma.token2;
    if (headers['X-Figma-Token'] !== figma.token && !isSecond) return { code: 403, body: { status: 403, err: 'Invalid token' } };
    if (figma.limited) return { code: 429, body: { err: 'Rate limit exceeded' }, headers: [{ name: 'Retry-After', value: String(figma.limited) }] };
    if (address === '/v1/me') return { code: 200, body: { id: isSecond ? '2' : '1', handle: isSecond ? 'Agency Bot' : 'YouTrack Bot', email: 'bot@example.com' } };
    if (address === '/v1/dev_resources' && method === 'PUT') {
      const r = payload.dev_resources[0];
      const mine = figma.dev.find((d) => d.id === r.id);
      if (!mine) return { code: 200, body: { links_updated: [], errors: [{ id: r.id, error: 'Dev resource not found' }] } };
      Object.assign(mine, r);
      return { code: 200, body: { links_updated: [r.id], errors: [] } };
    }
    if (address === '/v1/dev_resources' && method === 'POST') {
      const r = payload.dev_resources[0];
      if (figma.dev.some((d) => d.url === r.url && d.file_key === r.file_key && d.node_id === r.node_id)) return { code: 200, body: { links_created: [], errors: [{ error: 'Dev resource already exists' }] } };
      figma.made = (figma.made || 0) + 1;
      const made = { id: 'dev' + figma.made, ...r };
      figma.dev.push(made);
      return { code: 200, body: { links_created: [made], errors: [] } };
    }
    const m = /^\/v1\/(files|images)\/([^/]+)(\/.*)?$/.exec(address);
    const file = m && Object.prototype.hasOwnProperty.call(figma.files, m[2]) && figma.files[m[2]];
    // the limit of the plan in which the file lives; not for /meta
    if (m && figma.own[m[2]] && (m[1] === 'images' || !m[3])) return { code: 429, body: { err: 'Rate limit exceeded' }, headers: [{ name: 'Retry-After', value: String(figma.own[m[2]]) }] };
    if (!file) return { code: 404, body: { status: 404, err: 'Not found' } };
    if (isSecond ? !file.second : file.denied) return { code: 403, body: { status: 403, err: 'Forbidden' } };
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
    if (m[3] === '/comments') {
      return figma.noComments ? { code: 403, body: { status: 403, err: 'Invalid scope(s): file_content:read. This endpoint requires the file_comments:read scope' } }
        : { code: 200, body: { comments: file.comments || [] } };
    }
    if (m[3] === '/dev_resources') return { code: 200, body: { dev_resources: figma.dev.filter((d) => d.file_key === m[2]) } };
    if (m[3] && method === 'DELETE') {
      const there = figma.dev.some((d) => m[3].endsWith('/' + d.id));
      figma.dev = figma.dev.filter((d) => !m[3].endsWith('/' + d.id));
      return there ? { code: 200, body: '' } : { code: 404, body: { status: 404, err: 'Not found' } };
    }
    if (figma.refuse && query.node_last_modified) return { code: 400, body: { status: 400, err: 'Unknown parameter' } };
    if (ids.length) return { code: 200, body: { name: file.name, document: path(root, ids, query.depth === undefined ? 99 : Number(query.depth)) || { id: '0:0', children: [] } } };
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
  const world = { figma, base: 'https://youtrack.example.com', issues: [], people: {}, tags: [], mails: [], messages: [], probes: [], lost: [], pace: { run: 0, answer: 0 },
    // every world begins at the start of a minute, so that nothing depends on the moment of the test
    ahead: MINUTE - Date.now() % MINUTE,
    settings: { figmaToken: { secret: 'good-token' }, statusField: 'Design status', autoLink: true, backlinks: true }, steps: [], wait: 0 };
  // the time as the scripts see it; tests let minutes pass
  // clock: a time that stands still, so that only `ahead` counts
  world.now = () => (world.clock || Date.now()) + world.ahead;
  const Clock = class extends Date { static now() { return world.now(); } };
  const stores = [];
  const ofIssues = new Set();
  // what searches by extension property have found: [issue]
  const kept = new Map();
  let running = null;

  function properties(type) {
    const declared = Object.keys((extensions.entityTypeExtensions.find((e) => e.entityType === type) || { properties: {} }).properties);
    const values = {};
    stores.push(values);
    if (type === 'Issue') ofIssues.add(values);
    return new Proxy(values, {
      get(target, name) {
        if (typeof name === 'string' && !declared.includes(name)) throw new Error('undeclared property ' + name);
        const own = running && running.writes.get(target);
        return (own && name in own ? own : (running && running.seen.get(target)) || target)[name] ?? null;
      },
      set(target, name, value) {
        if (!declared.includes(name)) throw new Error('undeclared property ' + name);
        if (value !== null && typeof value !== 'string') throw new Error(name + ' takes only strings');
        if (!running) put(target, name, value);
        else {
          running.wrote = true;
          running.writes.set(target, { ...running.writes.get(target), [name]: value });
        }
        return true;
      }
    });
  }

  function put(target, name, value) {
    if (ofIssues.has(target) && (value === null) !== ((target[name] ?? null) === null)) kept.clear();
    target[name] = value;
  }

  const values = (world.values = ['Linked', 'Ready for dev', 'Completed']);
  const list = (name, typeName, names) => ({ name, typeName, get values() { return new FakeSet(names.map((n) => ({ name: n }))); },
    findValueByName: (n) => (names.includes(n) ? { name: n } : null), createValue: (n) => { running.wrote = true; names.push(n); return { name: n }; } });
  world.fields = [list('Design status', 'enum[1]', values), list('State', 'state[1]', ['Submitted', 'Open', 'In Progress', 'Fixed']), list('Priority', 'enum[1]', ['Major', 'Minor']),
    { name: 'Assignee', typeName: 'user[1]' }, { name: 'Due Date', typeName: 'date' }];
  world.projects = [];
  world.addProject = (key, name) => {
    world.projects.push({ key, name, extensionProperties: properties('Project'), get fields() { return new FakeSet(world.fields); },
      findFieldByName: (field) => (field === 'Design status' && world.hasField === false ? null : world.fields.find((f) => f.name === field) || null) });
    return world.projects[world.projects.length - 1];
  };
  world.project = world.addProject('SHOP', 'Web shop');
  world.app = { extensionProperties: properties('AppGlobalStorage') };

  // tests: { as: 'guest' } in a request, somebody without an account
  const person = (login, hasPermission = () => true) => (world.people[login] = { login, isBanned: false, hasPermission, extensionProperties: properties('User'),
    notify: (subject, body) => { running.wrote = true; world.mails.push({ to: login, subject, body }); } });
  world.permissions = ['READ_ISSUE', 'UPDATE_ISSUE', 'CREATE_COMMENT', 'UPDATE_PROJECT', 'UPDATE_PROFILE'];
  const user = person('nora', (key) => world.permissions.includes(key));
  const workflow = person('workflow');
  ['ayse', 'jonas', 'maya'].forEach((login) => person(login));
  person('guest', (key) => key === 'READ_ISSUE');

  world.addIssue = (id, summary, more = {}) => {
    const issue = { id, summary, description: '', url: world.base + '/issue/' + id, project: world.project, isReported: true, created: Clock.now() - 48 * 60 * MINUTE,
      isResolved: false, becomesReported: false, becomesRemoved: false, changed: [], comments: new FakeSet(), editedComments: new FakeSet(), pullRequests: new FakeSet(), fields: {}, tags: new FakeSet(),
      extensionProperties: properties('Issue'), visible: true, reporter: { ...world.people.ayse, hasPermission: () => more.trusted !== false }, made: [], old: {}, permittedGroup: null, permittedGroups: new FakeSet(), permittedUsers: new FakeSet(),
      isChanged: (name) => issue.changed.includes(name), oldValue: (name) => issue.old[name] ?? null, hiddenFrom: [], isVisibleTo: (who) => !issue.hiddenFrom.includes(who.login),
      addComment: (text) => { running.wrote = true; issue.made.push(text); return { text }; }, ...more };
    world.issues.push(issue);
    return issue;
  };

  /** Writes the extension properties that a script has changed. */
  function commit({ seen, writes }) {
    writes.forEach((own, target) => Object.keys(own).forEach((name) => {
      const [was, is] = [(seen.get(target) || {})[name] ?? null, target[name] ?? null];
      if (own[name] !== null && was !== null && is === null) throw new Error('another script has emptied ' + name);
      if (own[name] !== null && was === null && is !== null) throw Object.assign(new Error('another script has made ' + name), { clash: true });
    }));
    writes.forEach((own, target) => Object.keys(own).forEach((name) => put(target, name, own[name])));
  }

  /** Everything else that a script can change: fields, tags and comments of issues, the tags of the workflow account, and mails. */
  function snapshot() {
    return { issues: world.issues.map((issue) => ({ issue, fields: { ...issue.fields }, tags: [...issue.tags.list], made: [...issue.made] })), tags: [...world.tags], mails: [...world.mails] };
  }
  function restore({ issues, tags, mails }) {
    issues.forEach(({ issue, fields, tags: own, made }) => { Object.assign(issue, { fields: { ...fields }, made: [...made] }); issue.tags.list = [...own]; });
    Object.assign(world, { tags: [...tags], mails: [...mails] });
  }
  /** Adds what a script has changed between the two snapshots to what others have changed in the meantime. */
  function redo(before, mine) {
    const together = (now, was, is) => now.filter((one) => is.includes(one) || !was.includes(one)).concat(is.filter((one) => !was.includes(one) && !now.includes(one)));
    mine.issues.forEach(({ issue, fields, tags, made }, n) => {
      const was = before.issues[n];
      Object.keys({ ...was.fields, ...fields }).forEach((name) => { if (fields[name] !== was.fields[name]) issue.fields[name] = fields[name]; });
      issue.tags.list = together(issue.tags.list, was.tags, tags);
      issue.made.push(...made.slice(was.made.length));
    });
    world.tags = together(world.tags, before.tags, mine.tags);
    world.mails.push(...mine.mails.slice(before.mails.length));
  }

  let tagCount = 0;
  const nextTag = () => '10-' + (++tagCount);
  /** Own tags, and those that are shared with a group (without: who is not in it) or with single people. */
  const seesTag = (tag, who) => tag.owner === who || (!!tag.shareGroup && !(tag.shareGroup.without || []).includes(who.login)) || (tag.people || []).includes(who.login);

  /** As measured on YouTrack 2025.3: a new tag of the workflow account is shared with all users, and a private one of the same name is taken instead. */
  class Tag {
    constructor(name, owner) {
      const there = world.tags.find((tag) => tag.name === name);
      if (there) return there;
      Object.assign(this, { id: nextTag(), name, owner, shareGroup: { name: 'All Users' } });
      world.tags.push(this);
    }

    static findByName(name, all) {
      world.tags.forEach((tag) => { tag.id = tag.id || nextTag(); });
      return new FakeSet(world.tags.filter((tag) => tag.name === name && (all || seesTag(tag, running.me))));
    }
  }
  const real = (value) => (value && value.secret ? value.secret : value);

  const modules = {
    '@jetbrains/youtrack-scripting-api/entities': { Tag, Issue: { onChange: (rule) => rule, onSchedule: (rule) => rule, findById: (id) => world.issues.find((i) => i.id === id) || null } },
    '@jetbrains/youtrack-scripting-api/search': { search: (project, query, user_) => {
      const mine = world.issues.filter((issue) => (!project || issue.project === project) && (!user_ || issue.visible));
      if (query === 'created: {minus 1h} .. *') return new FakeSet(mine.filter((issue) => Clock.now() - issue.created < 60 * MINUTE));
      if (query === 'sort by: created asc') return new FakeSet(mine.sort((a, b) => a.created - b.created));
      if (typeof query === 'string') throw new Error('unknown query ' + query);
      const wanted = Object.entries(query.extensionPropertiesQuery || {});
      if (!wanted.length) throw new Error('Entity extension properties query cannot be empty');
      const key = JSON.stringify([project && project.key, wanted]);
      if (!kept.has(key)) kept.set(key, world.issues.filter((issue) => (!project || issue.project === project) && wanted.every(([k, v]) => issue.extensionProperties[k] === v)));
      const found = kept.get(key).filter((issue) => mine.includes(issue));
      // "If the query does not specify a sort order, YouTrack returns the matching issues in random order."
      if (!/sort by/.test(query.query)) {
        world.turned = !world.turned;
        if (world.turned) found.reverse();
      }
      return new FakeSet(found);
    } },
    '@jetbrains/youtrack-scripting-api/http': { Connection: class {
      constructor(url) {
        if (url !== FIGMA && url !== 'https://slack.com' && !/^https:\/\/[\w.-]+\.(?:logic\.azure|api\.powerplatform)\.com(?::443)?\/[\w/-]+$/.test(url)) throw new Error('unexpected host ' + url);
        Object.assign(this, { url, headers: {} });
      }
      // a secret shows only its mask to scripts; the real value goes out with the request
      addHeader(name, value) { this.headers[name] = real(value); return this; }
      bearerAuth(value) { return this.addHeader('Authorization', { secret: 'Bearer ' + real(value) }); }
      doSync(method, address, query, payload) {
        if (!old && (running.rule || running.wrote)) throw new Error('waits for a request while something is changed');
        running.waited = true;
        if (running.isStopped) throw new Error('the rule was stopped');
        const answer = this.answer(method, address, query, payload);
        running.isStopped = running.isScheduled && Clock.now() - running.rule.began > LONGEST_RUN;
        return answer;
      }
      doAsync(method, address, query, payload, name) {
        if (old) throw new Error('doAsync is not a function');
        if (running.isScheduled && !running.chain) throw new Error('the action of a scheduled rule sends a request, and its answer may be lost');
        const { answer } = world.pace;
        follow(name, { next: () => this.answer(method, address, query, payload), ms: typeof answer === 'function' ? answer(address, this.url) : running.isScheduled ? answer : 0 });
      }
      answer(...request) {
        try {
          return this.send(...request);
        } catch (e) {
          if (e.constructor !== Error) throw e;
          return old ? { code: undefined, headers: [], response: null, exception: null, toString: () => 'Failed to execute the request. Exception is\n' + e.message }
            : { code: undefined, headers: [], response: null, exception: { message: e.message } };
        }
      }
      send(method, address, query, payload) {
        // tests: what others do while a script waits, once
        const others = world.meanwhile;
        world.meanwhile = null;
        if (others) world.interrupt(others);
        if (this.url !== FIGMA) {
          const message = { url: this.url + address, method, headers: this.headers, query: Object.fromEntries(Object.entries(query).map(([k, v]) => [k, real(v)])), body: JSON.parse(payload) };
          // the app asks whether the service is there again: without the secret, so nothing happens there
          const isProbe = !Object.keys(message.body).length;
          (isProbe ? world.probes : world.messages).push(message);
          const isSlack = this.url === 'https://slack.com';
          const usual = isProbe ? { code: isSlack ? 200 : 401, body: { ok: false, error: 'not_authed' } } : isSlack ? { code: 200, body: { ok: true } } : { code: 202, body: '' };
          const said = (world.channel && world.channel(isProbe ? { ...message, isProbe, body: { text: '' } } : message)) || usual;
          if (said.lost) throw new Error('connect timed out');
          return { code: said.code, headers: said.headers || [], response: typeof said.body === 'string' ? said.body : JSON.stringify(said.body) };
        }
        // what a Server without the certificate of its proxy gets
        if (figma.noAnswer) throw new Error(figma.noAnswer);
        const answer = figma.request(method, address, query, this.headers, payload ? JSON.parse(payload) : undefined);
        return { code: answer.code, headers: answer.headers || [], response: typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body) };
      }
    } }
  };
  /** The script goes on with this async function. */
  function follow(name, more) {
    if (running.follows) throw new Error('only one async call for each run');
    if (!running.functions || !running.functions[name]) throw new Error('no async function ' + name);
    running.follows = { name, ...more };
  }
  const quiet = { ...console, warn: (...args) => { (world.warnings = world.warnings || []).push(args.join(' ')); } };
  const load = (name) => {
    if (modules[name]) return modules[name];
    const module = { exports: {} };
    modules[name] = module.exports;
    new Function('require', 'module', 'exports', 'console', 'Date', sources[FILES.indexOf(name.replace('./', ''))])(load, module, module.exports, quiet, Clock);
    return (modules[name] = module.exports);
  };
  world.core = load('./figma-core');
  // the scheduled rule has a minute of its own for each project. Tests run it when they want to, unless they set world.turns
  const api = load('./figma-api');
  const { isTurn, roundOf } = api;
  api.isTurn = (project) => !world.turns || isTurn(project);
  api.roundOf = (project) => (world.turns ? roundOf(project) : Clock.now() - 4 * MINUTE);
  const paces = load('./paces');
  const { every, spareOf } = paces;
  const FIVE = { all: 5, hot: 5, near: 5, hotLooks: 5, news: 1 };
  paces.every = (...all) => {
    const own = every(...all);
    return world.turns ? own : { ...own, ...FIVE, looks: Math.max(own.looks, 5) };
  };
  paces.spareOf = (...all) => (world.turns ? spareOf(...all) : null);
  const { endpoints, asyncFunctions } = load('./backend').httpHandler;
  const change = load('./autolink').rule;
  const pulls = load('./pull-requests').rule;
  const schedule = load('./sync').rule;
  const removal = load('./removed').rule;
  const news = load('./changed').rule;
  const automation = load('./automation-rule').rule;
  const global = load('./editor').httpHandler.endpoints;

  world.endpoints = endpoints.map((one) => one.method + ' ' + one.path);

  // a project can have settings of its own
  const settings = (project) => Object.assign({ toString: () => '' }, world.settings, project ? project.settings : null);

  /**
   * One run of a script, and the async functions after it, which tests let run with world.flush. rule: true for a rule for changes, and the
   * scheduled rule itself.
   */
  function script(ctx, functions, rule, action, chain = 0) {
    const stored = {};
    const isScheduled = !!rule && rule !== true;
    const state = { rule, functions, chain, isScheduled, me: ctx.currentUser, wrote: false, waited: false, follows: null, seen: new Map(stores.map((values_) => [values_, { ...values_ }])), writes: new Map() };
    const before = running;
    state.before = snapshot();
    const shown = () => world.issues.map((i) => [Object.entries(i.fields).map(([name, value]) => name + (value && (value.name || value.login || value))), i.tags.list.length, i.made.length]).join();
    const seenBefore = world.refuses ? shown() : '';
    running = state;
    try {
      action({ ...ctx,
        store: old ? undefined : (key, value) => {
          if (value !== null && typeof value === 'object' && !world.issues.includes(value) && !world.projects.includes(value)) throw new Error('ctx.store takes no objects');
          stored[key] = value;
        },
        invokeAsync: old ? undefined : (name, ms = 0, key = '') => follow(name, { next: () => undefined, ms, key }),
        globalStorage: world.app });
      if (state.isStopped) throw Object.assign(new Error('the rule was stopped'), { isStopped: true });
      if (!old && state.waited && state.wrote) throw new Error('an endpoint that waits for an answer changed something');
      // others may change the list in the meantime
      if (old && state.waited && [...state.writes.values()].some((own) => 'fdDesigns' in own)) throw new Error('a script that waits for an answer changed the list of designs');
      // another workflow of the project may not like what the rule has done, or a person. It does not notice extension properties
      const reason = world.refuses && ctx.issue && (rule || shown() !== seenBefore) && world.refuses(ctx.issue);
      if (reason) throw Object.assign(new Error(reason), { refused: true });
      commit(state);
    } catch (e) {
      restore(state.before);
      throw e;
    } finally {
      running = before;
    }
    if (!state.follows) return;
    if (chain >= 10) throw new Error('more than ten async steps');
    const { name, next, ms, key } = state.follows;
    const step = (isLost = () => false) => {
      // the request goes out in any case
      const response = next();
      // and nothing more happens in an issue that somebody has deleted
      if (isLost() || (ctx.issue && !world.issues.includes(ctx.issue))) return;
      const load_ = (key_) => (key_ in stored ? stored[key_] : null);
      // the settings are the ones of this moment
      script({ ...ctx, settings: settings(ctx.issue ? ctx.issue.project : ctx.project), response, load: load_ }, functions, rule, functions[name], chain + 1);
    };
    // what a function of a scheduled rule starts comes after its end
    Object.assign(step, { at: Clock.now() + ms + (isScheduled ? world.pace.run : 0), rule: isScheduled ? rule : null, call: name, key: key ? [name, key, ctx.issue.project.key].join(' ') : '' });
    // a later call with the same key takes the place of one that waits
    world.steps = world.steps.filter((other) => !step.key || other.key !== step.key || other.rule !== step.rule).concat(step);
    if (world.wait) setTimeout(() => { const first = world.steps.shift(); if (first) first(); }, world.wait);
  }

  /** The async functions that are due until then, one after the other. */
  function work(until) {
    for (;;) {
      const [step] = world.steps.filter((one) => !(one.at > until)).sort((a, b) => (a.at || 0) - (b.at || 0));
      if (!step) return;
      world.steps.splice(world.steps.indexOf(step), 1);
      const { rule } = step;
      if (step.at > Clock.now()) world.ahead += step.at - Clock.now();
      if (!rule) step();
      else {
        step(() => {
          // tests: (name of the function) => true, and YouTrack drops it
          const isLost = step.at < rule.busy || !!(world.drops && world.drops(step.call));
          if (isLost) {
            world.lost.push(step.call);
            quiet.warn('Error in async function \'' + step.call + '\': Context pool is already in use');
          } else rule.busy = Math.max(step.at, 0) + world.pace.run;
          return isLost;
        });
      }
    }
  }
  /** Tests: runs scripts of others in the middle of a script. They do not see what it has changed so far. */
  world.interrupt = (others) => {
    const me = running;
    const mine = snapshot();
    if (me) restore(me.before);
    running = null;
    try {
      others();
    } finally {
      running = me;
      if (me) {
        const { before } = me;
        me.before = snapshot();
        redo(before, mine);
      }
    }
  };
  world.flush = () => { if (!world.wait) work(Infinity); };

  /** What host.fetchApp does. entity: an issue, a project, or null for the endpoints of the whole YouTrack. init.as: login of the person. */
  world.request = (entity, path, init = {}) => {
    const who = init.as ? world.people[init.as] : user;
    const scope = !entity ? 'global' : world.projects.includes(entity) ? 'project' : 'issue';
    const method = init.method || 'GET';
    const endpoint = entity ? endpoints.find((e) => e.scope === scope && e.method === method && 'backend/' + e.path === path)
      : global.find((e) => e.scope === scope && e.method === method && 'editor/' + e.path === path);
    if (!endpoint) throw Object.assign(new Error('404 ' + path), { status: 404 });
    if (!endpoint.permissions.some((key) => who.hasPermission(key))) throw Object.assign(new Error('403'), { status: 403 });
    let answer = null;
    const response = { code: 200, json: (value) => { answer = JSON.stringify(value); } };
    try {
      script({ ...(entity ? { [scope]: entity } : {}), currentUser: who, settings: settings(entity && (entity.project || entity)), response,
        request: { json: () => JSON.parse(JSON.stringify(init.body || {})), getParameter: (name) => (init.query || {})[name] ?? null }
      }, asyncFunctions, false, endpoint.handle);
    } catch (e) {
      if (e.clash) {
        const why = 'PluggedStringAttribute is not unique. An entity with the same properties already exists. Edit one or more properties and try again.';
        throw Object.assign(new Error(old ? '400 Bad Request' : '409 Conflict'), { status: old ? 400 : 409, data: { error: 'invalid_properties', error_description: why } });
      }
      if (!e.refused) throw e;
      // measured on YouTrack 2025.3: a rule that refuses, and a rule with a mistake
      const broken = /threw an exception/.test(e.message);
      throw Object.assign(new Error(broken ? '500 Internal Server Error' : '400 Bad Request'), { status: broken ? 500 : 400,
        data: { error: broken ? 'Workflow runtime error' : 'Assertion failed', error_description: e.message, error_rule_name: 'other/rule' } });
    }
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
    // approvals: how many requests the person approves before declining one
    const approve = () => {
      if (init.method && init.method !== 'GET' && (world.declines || (world.approvals !== undefined && world.approvals-- <= 0))) throw new Error(`The ${init.method} request to "${path}" was declined by user`);
    };
    if (path === 'groups') return [{ id: '5-1', name: 'Not All Users' }, { id: '101-0', name: 'All Users' }].filter(({ name }) => name.includes(init.query.query));
    if (path === 'tags') {
      approve();
      const { name, readSharingSettings: read, tagSharingSettings: use } = init.body;
      // as measured on YouTrack 2025.3: nobody can make a second tag with the name of one that they see
      if (world.tags.some((tag) => tag.name === name && seesTag(tag, user))) fail(400, 'Bad Request');
      const id = nextTag();
      world.tags.push({ id, name, owner: user, shareGroup: read.permittedGroups[0].id === '101-0' ? { name: 'All Users' } : null, byPermission: use.permissionBasedTagAccess });
      return { id };
    }
    const [, id, app, rest] = /^issues\/([^/]+)(?:\/extensionEndpoints\/([^/]+)\/(.+))?$/.exec(path) || fail(404, 'Not Found');
    const issue = world.issues.find((i) => i.id.toLowerCase() === decodeURIComponent(id).toLowerCase() && i.visible) || fail(404, 'Not Found');
    if (!app) return view(issue);
    approve();
    if (app !== 'design-links' || world.detached) fail(404, 'Not Found');
    return world.request(issue, rest, init);
  };
  world.changed = (issue, change_) => {
    // as measured on YouTrack 2025.3: an issue that moves is found in its new project
    if (change_.project && change_.project !== issue.project) kept.clear();
    Object.assign(issue, { changed: [], old: {}, becomesReported: false, comments: new FakeSet(), editedComments: new FakeSet() }, change_);
    ['permittedGroups', 'permittedUsers'].filter((name) => !change_[name]).forEach((name) => { issue[name].added = new FakeSet(); });
    // as measured on YouTrack 2025.3: while somebody creates an issue, isReported is still false
    issue.isReported = !issue.becomesReported;
    const ctx = { issue, currentUser: user, settings: settings(issue.project) };
    if (change.guard(ctx)) script(ctx, change.asyncFunctions, true, change.action);
    if (news.guard(ctx)) script(ctx, undefined, true, news.action);
    issue.isReported = true;
  };
  /** Somebody deletes an issue. */
  world.remove = (issue) => {
    issue.becomesRemoved = true;
    const ctx = { issue, currentUser: user, settings: settings(issue.project) };
    if (!removal.runOn.removal) throw new Error('the rule does not run when an issue is deleted');
    if (removal.guard(ctx)) script(ctx, undefined, true, removal.action);
    world.issues.splice(world.issues.indexOf(issue), 1);
  };
  /** The pull request of an issue is new, or has a new state. */
  world.pull = (issue, pull) => {
    const all = new FakeSet([...issue.pullRequests.list, pull]);
    all.added = new FakeSet([pull]);
    issue.pullRequests = all;
    const ctx = { issue, currentUser: user, settings: settings(issue.project) };
    if (pulls.guard(ctx)) script(ctx, undefined, true, pulls.action);
    all.added = new FakeSet();
  };
  world.comment = (text, groups = [], old = undefined) => new FakeSet([{ text, permittedGroup: null, permittedGroups: new FakeSet(groups), permittedUsers: new FakeSet(),
    isChanged: (name) => name === 'text' && old !== undefined, oldValue: (name) => (name === 'text' && old !== undefined ? old : null) }]);
  /**
   * One run of a scheduled rule for all projects. A failure concerns only one issue. Returns the query for the first project. As measured on
   * YouTrack 2025.3: the issues of all projects come in the order of their numbers. After three minutes YouTrack stops the rule, undoes what
   * it does for the present issue, and skips the others.
   */
  function runNow(rule) {
    const { run: runMs, search: searchMs = runMs } = world.pace;
    const spend = (ms = runMs) => { world.ahead += ms; };
    const queries = world.projects.map((project) => { spend(searchMs); return rule.search({ project, settings: settings(project), globalStorage: world.app }); });
    const numberOf = (id) => Number(/\d+$/.exec(id)[0]);
    const ids = queries.reduce((all, query) => all.concat((/^issue id: (.+)$/.exec(query) || ['', ''])[1].split(', ').filter(Boolean)), [])
      .sort((a, b) => numberOf(a) - numberOf(b));
    rule.began = Clock.now();
    const isOver = ids.some((id) => {
      spend();
      const issue = world.issues.find((i) => i.id === id);
      // somebody has deleted it meanwhile
      if (!issue) return false;
      try {
        script({ issue, currentUser: workflow, settings: settings(issue.project) }, rule.asyncFunctions, rule, rule.action);
      } catch (e) {
        if (e.isStopped) return true;
        quiet.warn('failed for ' + id + ': ' + e.message);
        if (!world.refuses) throw e;
      }
      return Clock.now() - rule.began > LONGEST_RUN;
    });
    if (isOver) {
      world.stopped = (world.stopped || 0) + 1;
      quiet.warn('Rule execution for other issues will be skipped');
    }
    // what was due in the meantime is lost
    rule.busy = Clock.now();
    return queries[0];
  }
  const run = (rule) => {
    const query = runNow(rule);
    world.flush();
    return query;
  };
  /** One run of the checks. Of two in a row the second one is a minute later. */
  world.tick = () => {
    world.ahead += Math.max((world.ticked || 0) + MINUTE - Clock.now(), 0);
    world.ticked = Clock.now();
    return run(schedule);
  };
  /** Minutes with a run of the automation. */
  world.minutes = (n = 1) => {
    let query = '';
    for (let i = 0; i < n; i++) {
      world.ahead += MINUTE;
      query = run(automation);
    }
    return query;
  };
  /** Minutes in which both rules run at their times, and everything between them. each: called before every run of the checks. */
  world.live = (n, each) => {
    for (let i = 0; i < n; i++) {
      [schedule, automation].forEach((rule) => {
        const now = Clock.now();
        const next = now - (now - Number(rule.cron.split(' ')[0]) * 1000) % MINUTE + MINUTE;
        work(next - 1);
        world.ahead += Math.max(next - Clock.now(), 0);
        if (each && rule === schedule) each(i);
        runNow(rule);
      });
    }
  };
  /** For random.js, which gives everything its own time. */
  world.engine = { work, runNow, rules: [schedule, automation] };
  world.designs = (issue) => world.core.readStore(issue.extensionProperties.fdDesigns, issue.extensionProperties.fdFigma, issue.extensionProperties.fdDone);
  /** Stores what a test has changed in world.designs(issue). */
  world.keep = (issue, store) => { const parts = world.core.storeParts(store); Object.assign(issue.extensionProperties, { fdDesigns: parts.designs, fdFigma: parts.figma }); };
  /** What the project knows about files, as JSON. */
  const parts = Array.from({ length: 10 }, (_, n) => 'fdChecks' + n);
  Object.defineProperty(world, 'checks', {
    get: () => JSON.stringify(Object.assign({}, ...parts.map((part) => world.core.parse(world.project.extensionProperties[part])))),
    set: (text) => {
      const all = Object.entries(world.core.parse(text));
      parts.forEach((part, n) => { world.project.extensionProperties[part] = text && !all.length ? text : JSON.stringify(Object.fromEntries(all.filter(([key]) => key.charCodeAt(key.length - 1) % 10 === n))); });
    }
  });
  /** Makes everything look as if it was checked some minutes ago. */
  world.age = (issue, minutes) => {
    const store = world.designs(issue);
    store.items.forEach((i) => { ['checked', 'nodeAt'].forEach((k) => { if (i[k]) i[k] -= minutes * MINUTE; }); });
    world.keep(issue, store);
    const checks = JSON.parse(world.checks);
    Object.values(checks).forEach((c) => { ['c', 'n', 'w'].forEach((k) => { if (c[k]) c[k] -= minutes * MINUTE; }); });
    world.checks = JSON.stringify(checks);
  };
  return world;
}
