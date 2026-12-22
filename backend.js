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
 * Design Links – endpoints for the widgets.
 *
 * What changes an issue is saved and answered at once; Figma is asked after that (design-sync.js), and the panel asks for the
 * designs again until `busy` is 0. Three endpoints only hand an answer of Figma on to the widget and change nothing: frames,
 * images and project/status.
 *
 * What readers of an issue can see: the picture and the names of a linked frame. Only when the link is to a whole file, a page
 * or a section can they go through the frames in it, and `images` checks that again for every request.
 *
 * Refusals have the code of the problem and { error, until }.
 */
const search = require('@jetbrains/youtrack-scripting-api/search');
const core = require('./figma-core');
const api = require('./figma-api');
const sync = require('./design-sync');

const FRESH_MS = 2 * 60 * 1000;
const BUSY_MS = 60 * 1000;
const FILE_REQUESTS = 6;
const MAX_FRAMES = 200;
const MAX_IMAGES = 24;
const MAX_ISSUES = 500;
const FRAMES = ['FRAME', 'SECTION', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE', 'GROUP', 'SLIDE'];
const CONTAINERS = ['SECTION', 'CANVAS'];
const SHOWN = ['id', 'key', 'node', 'kind', 'slug', 'url', 'title', 'file', 'type', 'status', 'at', 'by', 'thumb', 'checked', 'err', 'dev'];
const STATUS = { url: 400, draft: 409, full: 409, gone: 404, notFound: 404, forbidden: 403, rate: 429, noToken: 424, token: 424, network: 502, figma: 502 };

function body(ctx) {
  try {
    const value = ctx.request.json();
    return value && typeof value === 'object' ? value : {};
  } catch (e) {
    return {};
  }
}

/** A new issue that nobody has created yet. YouTrack makes another issue from it, without what apps stored in the draft. */
function isDraft(ctx) {
  return ctx.issue.isReported === false;
}

function mayUpdate(ctx) {
  try {
    return ctx.currentUser.hasPermission('UPDATE_ISSUE', ctx.issue.project);
  } catch (e) {
    return false;
  }
}

function canEdit(ctx) {
  return !isDraft(ctx) && mayUpdate(ctx);
}

function refuse(ctx, code, until) {
  ctx.response.code = STATUS[code] || 502;
  ctx.response.json({ error: code, until: until || 0 });
}

function fail(ctx, error) {
  if (!error.figma) throw error;
  refuse(ctx, error.figma, error.until);
}

/**
 * When Figma was asked about a design last. checks: the scheduled rule may have looked at it later than the issue says.
 * For a frame only a look at the frame counts: its status may change without a new version of the file. When Figma refuses
 * the file, there is no frame to look at.
 */
function lastLook(item, checks) {
  const check = checks[item.key] || {};
  if (!item.checked) return 0;
  return item.node && !item.err ? Math.max(item.nodeAt || item.checked, check.n || 0) : Math.max(item.checked, check.c || 0);
}

/** What widgets get of a design. */
function view(item, checks) {
  const shown = {};
  SHOWN.forEach((name) => { shown[name] = item[name]; });
  shown.checked = lastLook(item, checks);
  return shown;
}

/** The state of the panel. */
function answer(ctx, extra) {
  const project = ctx.issue.project;
  const store = sync.load(ctx.issue);
  const checks = sync.readChecks(project);
  const now = Date.now();
  ctx.response.json(Object.assign({
    items: store.items.map((item) => view(item, checks)),
    canEdit: canEdit(ctx),
    // text: links in the description are added when the issue is created. Not for people who may only report issues
    notYet: !isDraft(ctx) || !mayUpdate(ctx) ? '' : sync.on(ctx, 'autoLink') ? 'text' : 'later',
    hasToken: api.hasToken(ctx),
    until: api.pausedUntil(project),
    busy: store.busy && now - store.busy < BUSY_MS ? store.busy : 0,
    problem: store.problem,
    // designs in the description that the panel should ask for
    unstored: canEdit(ctx) ? sync.unstored(ctx, ctx.issue).length : 0,
    // Dev resources that could not be deleted yet
    left: store.left.filter((entry) => entry.wait > 0).length,
    now: now
  }, extra));
}

function list(ctx) {
  answer(ctx);
}

/** Saves the issue and lets Figma be asked after the answer. Returns the time when the check began. */
function check(ctx, store, todo, nodeAge) {
  const began = Date.now();
  store.busy = began;
  store.problem = null;
  sync.save(ctx.issue, store);
  sync.start(ctx, { rule: false, issue: ctx.issue.id, busy: began, nodeAge: nodeAge, files: FILE_REQUESTS, todo: todo });
  return began;
}

/** One task for each file. */
function files(ctx, items) {
  return sync.unique(items.map((item) => item.key)).map((key) => ({
    t: 'meta', key: key, rows: items.filter((item) => item.key === key).map((item) => [ctx.issue.id, item.id])
  }));
}

/**
 * { url } from the panel, { designs: [{ url, names }], source: 'figma' } from the page that the Figma plugin opens. It sends
 * the names in case the account of the app cannot read them.
 */
function link(ctx) {
  if (isDraft(ctx)) return refuse(ctx, 'draft');
  const req = body(ctx);
  const fromFigma = req.source === 'figma';
  const wanted = (Array.isArray(req.designs) ? req.designs.slice(0, core.MAX_DESIGNS) : [req])
    .map((design) => ({ link: core.parseUrl(design && design.url), names: design && design.names }))
    .filter((design) => design.link);
  if (!wanted.length) return refuse(ctx, 'url');
  const store = sync.load(ctx.issue);
  const known = [];
  const added = [];
  let full = 0;
  wanted.forEach((design) => {
    if (core.find(store, design.link.id)) {
      if (!added.some((item) => item.id === design.link.id)) known.push(design.link.id);
      return;
    }
    const item = core.add(store, design.link, { now: Date.now(), by: ctx.currentUser.login, source: fromFigma ? 'figma' : 'panel' });
    if (!item) {
      full += 1;
      return;
    }
    core.addNames(item, design.names);
    added.push(item);
  });
  if (!known.length && !added.length) return refuse(ctx, 'full');
  const todo = files(ctx, added);
  // people who link from Figma look for the issue there, also when somebody deleted its Dev resource before
  if (fromFigma && sync.on(ctx, 'backlinks')) known.forEach((id) => todo.push({ t: 'look', rows: [[ctx.issue.id, id]] }));
  if (added.length) sync.setField(ctx, ctx.issue, store);
  if (todo.length) check(ctx, store, todo, 0);
  return answer(ctx, { id: added.length ? added[0].id : known[0], known: !added.length, already: known, full: full });
}

function unlink(ctx) {
  const store = sync.load(ctx.issue);
  const item = core.remove(store, String(body(ctx).id || ''));
  if (item) {
    const task = sync.leave(store, item);
    sync.setField(ctx, ctx.issue, store);
    sync.save(ctx.issue, store);
    if (task) sync.start(ctx, { rule: false, nodeAge: 0, files: 0, todo: [task(ctx.issue)] });
  }
  answer(ctx);
}

/**
 * { force, since }: force is the Sync button. An issue with many files needs several calls: `since` (from the first
 * answer) asks for what was not checked since then. Without both only designs that were not checked in the last minutes.
 */
function refresh(ctx) {
  const req = body(ctx);
  const store = sync.load(ctx.issue);
  const now = Date.now();
  const since = Number(req.since) || 0;
  const force = req.force === true;
  const checks = sync.readChecks(ctx.issue.project);
  const found = sync.unstored(ctx, ctx.issue);
  found.forEach((entry) => core.add(store, entry, { now: now, by: ctx.issue.reporter.login, source: 'text' }));
  if (found.length) sync.setField(ctx, ctx.issue, store);
  const age = force || since ? 0 : FRESH_MS;
  const due = store.items.filter((item) => force || lastLook(item, checks) < (since || now - age));
  if (!due.length || (store.busy && now - store.busy < BUSY_MS)) return answer(ctx);
  // the Sync button fills an empty field again
  if (force && !ctx.issue.fields[sync.text(ctx, 'statusField')]) store.filled = '';
  if (force) due.forEach((item) => { Object.assign(item, { dev: item.dev === 'failed' ? '' : item.dev, devWait: 0 }); });
  return answer(ctx, { since: check(ctx, store, files(ctx, due), age) - age });
}

function comment(ctx) {
  const item = core.find(sync.load(ctx.issue), String(body(ctx).id || ''));
  if (!item) return refuse(ctx, 'gone');
  ctx.issue.addComment(core.liveMarkdown(item));
  return answer(ctx);
}

// ------------------------------------------------------------------ viewer

function frame(node, page) {
  const box = node.absoluteBoundingBox || {};
  return {
    id: node.id, name: core.clean(node.name, 200), page: page,
    status: core.readStatus(node.devStatus && node.devStatus.type),
    w: Math.round(Number(box.width) || 0), h: Math.round(Number(box.height) || 0)
  };
}

function framesOf(node, page) {
  return (Array.isArray(node.children) ? node.children : [])
    .filter((child) => child && child.visible !== false && FRAMES.indexOf(child.type) >= 0 && core.nodeId(child.id))
    .map((child) => frame(child, page));
}

/** The frames that readers of the issue may go through: what the link points to, and nothing beside it. */
function readFrames(ctx, item) {
  const project = ctx.issue.project;
  if (!item.node) {
    const pages = (api.ask(ctx, project, api.requests.pages(item.key)).document || {}).children || [];
    return pages.reduce((all, page) => all.concat(framesOf(page, core.clean(page.name, 200))), []);
  }
  if (CONTAINERS.indexOf(item.type) >= 0) {
    const entry = (api.ask(ctx, project, api.requests.children(item.key, [item.node])).nodes || {})[item.node];
    const node = entry && entry.document;
    const inside = node ? framesOf(node, core.clean(node.name, 200)) : [];
    return item.type === 'SECTION' && node ? [frame(node, '')].concat(inside) : inside;
  }
  return [{ id: item.node, name: core.title(item), page: '', status: item.status, w: 0, h: 0 }];
}

function designOf(ctx, id) {
  return core.find(sync.load(ctx.issue), String(id || ''));
}

function frames(ctx) {
  const item = designOf(ctx, ctx.request.getParameter('id'));
  if (!item) return refuse(ctx, 'gone');
  try {
    const all = readFrames(ctx, item);
    return ctx.response.json({ frames: all.slice(0, MAX_FRAMES), total: all.length });
  } catch (e) {
    return fail(ctx, e);
  }
}

/** { id, nodes, full }: addresses of pictures. Small ones for the list of frames, a large one for the viewer. */
function images(ctx) {
  const req = body(ctx);
  const item = designOf(ctx, req.id);
  if (!item) return refuse(ctx, 'gone');
  const nodes = sync.unique((Array.isArray(req.nodes) ? req.nodes : []).slice(0, MAX_IMAGES).map(core.nodeId).filter(Boolean))
    .slice(0, req.full === true ? 1 : MAX_IMAGES);
  if (!nodes.length) return ctx.response.json({ images: {} });
  try {
    if (item.node && nodes.some((id) => id !== item.node)) {
      const allowed = readFrames(ctx, item).map((f) => f.id);
      if (nodes.some((id) => allowed.indexOf(id) < 0)) return refuse(ctx, 'forbidden');
    }
    return ctx.response.json({ images: api.ask(ctx, ctx.issue.project, api.requests.images(item.key, nodes, req.full === true ? 2 : 0.25)).images || {} });
  } catch (e) {
    return fail(ctx, e);
  }
}

// ------------------------------------------------------------------ project

function projectDesigns(ctx) {
  const checks = sync.readChecks(ctx.project);
  const rows = [];
  let count = 0;
  search.search(ctx.project, { query: 'sort by: updated desc', extensionPropertiesQuery: { fdLinked: 'yes' } }, ctx.currentUser)
    .forEach((issue) => {
      count += 1;
      if (count > MAX_ISSUES) return;
      const about = { id: issue.id, summary: String(issue.summary || ''), url: issue.url, resolved: !!issue.isResolved };
      sync.load(issue).items.forEach((item) => rows.push({ issue: about, item: view(item, checks) }));
    });
  ctx.response.json({ rows: rows, more: count > MAX_ISSUES });
}

/** The field for the status of designs, and which of its values are missing. */
function statusField(ctx) {
  const name = sync.text(ctx, 'statusField');
  const state = { field: name, hasField: false, missing: [] };
  try {
    const field = name && ctx.project.findFieldByName(name);
    state.hasField = !!field;
    if (field && typeof field.findValueByName === 'function') {
      state.missing = Object.keys(sync.FIELD_VALUES).map((key) => sync.FIELD_VALUES[key]).filter((label) => !field.findValueByName(label));
    }
  } catch (e) {
    sync.log('field "' + name + '"', e);
  }
  return state;
}

/** Tells project admins whether the token works and the field is ready. */
function projectStatus(ctx) {
  const state = Object.assign(statusField(ctx), { account: '', plan: false, error: '', reason: '', until: 0, backlinks: sync.on(ctx, 'backlinks') });
  try {
    state.account = core.clean(api.ask(ctx, ctx.project, api.requests.me()).handle, 200);
  } catch (e) {
    if (!e.figma) throw e;
    // a token of a plan belongs to nobody, so Figma does not say whose it is
    if (e.figma === 'forbidden') state.plan = true;
    else Object.assign(state, { error: e.figma, reason: e.reason || '', until: e.until || 0 });
  }
  ctx.response.json(state);
}

/** A project admin asked for the missing values of the field. */
function addValues(ctx) {
  const { field, missing } = statusField(ctx);
  if (missing.length) {
    const target = ctx.project.findFieldByName(field);
    missing.forEach((label) => target.createValue(label));
  }
  ctx.response.json(statusField(ctx));
}

exports.httpHandler = {
  endpoints: [
    { scope: 'issue', method: 'GET', path: 'designs', permissions: ['READ_ISSUE'], handle: list },
    { scope: 'issue', method: 'POST', path: 'designs/link', permissions: ['UPDATE_ISSUE'], handle: link },
    { scope: 'issue', method: 'POST', path: 'designs/unlink', permissions: ['UPDATE_ISSUE'], handle: unlink },
    { scope: 'issue', method: 'POST', path: 'designs/refresh', permissions: ['UPDATE_ISSUE'], handle: refresh },
    { scope: 'issue', method: 'POST', path: 'designs/comment', permissions: ['CREATE_COMMENT'], handle: comment },
    { scope: 'issue', method: 'GET', path: 'designs/frames', permissions: ['READ_ISSUE'], handle: frames },
    { scope: 'issue', method: 'POST', path: 'designs/images', permissions: ['READ_ISSUE'], handle: images },
    { scope: 'project', method: 'GET', path: 'project/designs', permissions: ['READ_ISSUE'], handle: projectDesigns },
    { scope: 'project', method: 'GET', path: 'project/status', permissions: ['UPDATE_PROJECT'], handle: projectStatus },
    { scope: 'project', method: 'POST', path: 'project/values', permissions: ['UPDATE_PROJECT'], handle: addValues }
  ],
  asyncFunctions: sync.asyncFunctions
};
