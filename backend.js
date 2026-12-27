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
 * designs again until `busy` is 0. With `since` in the answer it has to ask for a check of designs that are older. Five endpoints
 * wait for an answer, hand it on to the widget and change nothing: frames, images, remarks, project/status and project/rules/test.
 *
 * Whoever opens an issue, or comes back to it, sees within seconds what has changed in Figma, although nobody has clicked Sync. One small
 * request tells whether a file has a new version, and only then there are others. See refresh, and leftFor in paces.js.
 *
 * What readers of an issue can see: the picture and the names of a linked frame. Only when the link is to a whole file, a page
 * or a section can they go through the frames in it, and `images` checks that again for every request. Figma allows the app only
 * some of these requests a minute. So nobody can use them up without an account, and readers wait longer after a limit than the
 * scheduled rule and people who work on the issue. Comments and annotations from Figma have names and words of colleagues, so only
 * people who may update the issue get them.
 *
 * Refusals have the code of the problem and { error, until }.
 */
const search = require('@jetbrains/youtrack-scripting-api/search');
const core = require('./figma-core');
const api = require('./figma-api');
const automation = require('./automation');
const checks = require('./checks');
const remarks = require('./remarks');
const field = require('./status-field');
const { isDown, load, log, on, save, text, unique } = require('./common');
const sync = require('./design-sync');
const paces = require('./paces');
const turns = require('./turns');
const web = require('./web');

// when somebody opens an issue, Figma is asked about files that nobody has checked for so long. Not longer: people come to it right from Figma.
// The pointer that crosses the panel, or an issue that is only still open, is a weaker sign, and leaves more to the others
const FRESH_MS = 5 * 1000;
const WEAK_FRESH_MS = 20 * 1000;
// and about their frames, too, if the last look at them is so old. The status of a frame can change without a new version of the file
const LOOK_MS = 2 * 60 * 1000;
const READERS_WAIT_MS = 5 * 60 * 1000;
const BUSY_MS = 60 * 1000;
const FILE_REQUESTS = 6;
// and so many files, and requests of that kind, when somebody has only opened the issue
const FILES_AT_ONCE = 5;
const LOOKS_AT_ONCE = 3;
// as `since`: designs that were never checked
const NEVER = 1;
const MAX_FRAMES = 200;
const MAX_IMAGES = 24;
const MAX_ISSUES = 500;
const MAX_SEEN_ISSUES = 100;
const MAX_SEEN_LENGTH = 20000;
const FRAMES = ['FRAME', 'SECTION', 'COMPONENT', 'COMPONENT_SET', 'INSTANCE', 'GROUP', 'SLIDE'];
const CONTAINERS = ['SECTION', 'CANVAS'];
// people without an account, in a YouTrack that lets them read
const GUEST = 'guest';
const SHOWN = ['id', 'key', 'node', 'kind', 'slug', 'url', 'title', 'file', 'type', 'status', 'at', 'by', 'thumb', 'w', 'checked', 'err', 'dev', 'note'];
// how somebody looks at designs: size of the previews in the panel, and of a design in the viewer
const LOOKS = { size: ['small', 'large'], fit: ['all', 'width'] };
const STATUS = {
  url: 400, rule: 400, draft: 409, full: 409, gone: 404, notFound: 404, forbidden: 403, guest: 403, rate: 429, noToken: 424, token: 424, network: 502, figma: 502
};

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

function may(ctx, permission) {
  try {
    return ctx.currentUser.hasPermission(permission, ctx.issue.project);
  } catch (e) {
    return false;
  }
}

const mayUpdate = (ctx) => may(ctx, 'UPDATE_ISSUE');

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
 * When Figma was asked about a design last. seen: the scheduled rule may have looked at it later than the issue says.
 * For a frame only a look at the frame counts: its status may change without a new version of the file. When Figma refuses
 * the file, there is no frame to look at.
 */
function lastLook(item, seen) {
  const check = seen[item.key] || {};
  if (!item.checked) return 0;
  if (item.node && !item.err) return Math.max(item.nodeAt || item.checked, check.n || 0);
  // the file has a new version, and nobody has looked yet whether the frame is there again
  return Math.max(item.checked, (item.node && check.v === '' ? 0 : check.c) || 0);
}

/** The app has seen a new version of the file, and nobody has looked at the frame or found out since then that it is as new. */
function isBehind(item, seen) {
  const check = seen[item.key] || {};
  return !!item.node && !item.err && check.v === '' && Math.max(lastLook(item, seen), item.checked) < check.c;
}

/** Until when has the file of a design had no new version, as far as the app knows? */
function askedUntil(item, seen) {
  const look = lastLook(item, seen);
  return !look || !item.node || item.err || isBehind(item, seen) ? look : Math.max(item.checked, (seen[item.key] || {}).c || 0);
}

/** And its name and its status? The last look at the frame was not long before then: a new status may leave the version alone. */
function namedUntil(item, seen) {
  const asked = askedUntil(item, seen);
  return !item.node || item.err ? asked : Math.min(asked, lastLook(item, seen) + LOOK_MS);
}

/** Until when has a design been in Figma as the issue shows it, as far as the app knows? Its picture is as new as its name. */
const knownUntil = (item, seen) => (sync.needsPicture(item, Date.now(), false) ? Math.min(askedUntil(item, seen), item.thumbAt) : namedUntil(item, seen));

/** Figma does not show the file at the moment. So nobody asks for it, only because an issue is open. */
const isWaiting = (item, seen) => checks.isWaiting(seen[item.key] || {});

/** How old is what the issue shows? Without designs that nobody has checked yet. */
const ageOf = (items, seen, now) => items.filter((item) => item.checked && !isWaiting(item, seen))
  .reduce((most, item) => Math.max(most, now - knownUntil(item, seen)), 0);

/** What widgets get of a design. */
function view(item, seen) {
  const shown = {};
  SHOWN.forEach((name) => { shown[name] = item[name]; });
  return Object.assign(shown, { checked: lastLook(item, seen), known: knownUntil(item, seen) });
}

/** The state of the panel. */
function answer(ctx, extra) {
  const project = ctx.issue.project;
  const store = load(ctx.issue);
  const looks = checks.read(project);
  const now = Date.now();
  ctx.response.json(Object.assign({
    items: store.items.map((item) => view(item, looks)),
    canEdit: canEdit(ctx),
    canComment: may(ctx, 'CREATE_COMMENT'),
    canNote: ctx.currentUser.hasPermission('UPDATE_PROFILE'),
    // text: links in the description are added when the issue is created. Not for people who may only report issues
    notYet: !isDraft(ctx) || !mayUpdate(ctx) ? '' : on(ctx, 'autoLink') ? 'text' : 'later',
    hasToken: api.hasToken(ctx),
    until: api.pausedUntil(project, false),
    busy: store.busy && now - store.busy < BUSY_MS ? store.busy : 0,
    problem: store.problem,
    age: ageOf(store.items, looks, now),
    // designs in the description that the panel should ask for
    unstored: canEdit(ctx) ? sync.unstored(ctx, ctx.issue).length : 0,
    // Dev resources that could not be deleted yet
    left: store.left.filter((entry) => entry.wait > 0 && !entry.shut).length,
    seen: seenIn(readSeen(ctx.currentUser), ctx.issue),
    look: lookOf(ctx.currentUser),
    issue: ctx.issue.id,
    now: now
  }, extra));
}

function list(ctx) {
  answer(ctx);
}

// ------------------------------------------------------------------ "Updated" since the last visit

/** What somebody has seen, in their profile: [[ID of an issue, { ID of a design: time of its last change }]], the newest first. */
function readSeen(user) {
  try {
    const list = JSON.parse(user.extensionProperties.fdSeen || '[]');
    return (Array.isArray(list) ? list : []).filter((entry) => Array.isArray(entry) && typeof entry[0] === 'string' && !!entry[1] && typeof entry[1] === 'object');
  } catch (e) {
    return [];
  }
}

function seenIn(list, issue) {
  const entry = list.filter((one) => one[0] === issue.id)[0];
  return entry ? entry[1] : {};
}

/** { designs: { ID: time } }: the changes that the panel has shown to somebody. It is written to nobody but the person who asks. */
function markSeen(ctx) {
  const given = body(ctx).designs;
  const list = readSeen(ctx.currentUser);
  const before = seenIn(list, ctx.issue);
  const now = {};
  load(ctx.issue).items.forEach((item) => {
    const at = Math.min(Number(given && given[item.id]) || 0, item.at) || Number(before[item.id]) || 0;
    if (at) now[item.id] = at;
  });
  if (JSON.stringify(now) !== JSON.stringify(before)) {
    const next = [[ctx.issue.id, now]].concat(list.filter((one) => one[0] !== ctx.issue.id)).slice(0, MAX_SEEN_ISSUES);
    while (next.length > 1 && JSON.stringify(next).length > MAX_SEEN_LENGTH) next.pop();
    ctx.currentUser.extensionProperties.fdSeen = JSON.stringify(next);
  }
  ctx.response.json({ seen: now });
}

/** What somebody has chosen, in their profile, or the first of the choices. */
function lookOf(user) {
  const kept = core.parse(user.extensionProperties.fdView);
  const look = {};
  Object.keys(LOOKS).forEach((name) => { look[name] = LOOKS[name].indexOf(kept[name]) < 0 ? LOOKS[name][0] : kept[name]; });
  return look;
}

/** { size } or { fit } */
function keepLook(ctx) {
  const req = body(ctx);
  const look = lookOf(ctx.currentUser);
  const before = JSON.stringify(look);
  Object.keys(LOOKS).forEach((name) => { if (LOOKS[name].indexOf(req[name]) >= 0) look[name] = req[name]; });
  if (JSON.stringify(look) !== before) ctx.currentUser.extensionProperties.fdView = JSON.stringify(look);
  ctx.response.json({ look: look });
}

/**
 * Saves the issue and lets Figma be asked after the answer. left: given when somebody has only opened the issue, see dueNow: so many of Figma's
 * most limited requests (looks) may the app send because of that, and for new designs in any case. Returns the time when the check began.
 */
function check(ctx, store, todo, left) {
  const began = Date.now();
  store.busy = began;
  store.problem = null;
  save(ctx.issue, store);
  // frames that were looked at before that are looked at again, or only those in files with a new version
  todo.forEach((task) => { task.before = !left ? began : left.looks && !left.isMore ? began - LOOK_MS : 0; });
  const files = left ? Math.min(left.looks, FILE_REQUESTS) : FILE_REQUESTS;
  sync.start(ctx, { rule: false, look: left && left.isNew ? 'new' : !!left, issue: ctx.issue.id, busy: began, files: files, todo: todo });
  return began;
}

/**
 * { url } or { designs: [{ url }] } from the panel, { designs: [{ url, names }], source: 'figma' } from the Figma plugin and the page that
 * it opens. They send the names in case the account of the app cannot read them. later: a workflow does not let the person change the
 * custom field, so the automation has to do it.
 */
function link(ctx) {
  if (isDraft(ctx)) return refuse(ctx, 'draft');
  const req = body(ctx);
  const fromFigma = req.source === 'figma';
  const wanted = (Array.isArray(req.designs) ? req.designs.slice(0, core.MAX_DESIGNS) : [req])
    .map((design) => ({ link: core.parseUrl(design && design.url), names: design && design.names }))
    .filter((design) => design.link);
  if (!wanted.length) return refuse(ctx, 'url');
  const store = load(ctx.issue);
  const known = [];
  const added = [];
  let full = 0;
  wanted.forEach((design) => {
    if (core.find(store, design.link.id)) {
      if (!added.some((item) => item.id === design.link.id)) known.push(design.link.id);
      return;
    }
    const item = core.add(store, design.link, { now: Date.now(), source: fromFigma ? 'figma' : 'panel' });
    if (!item) {
      full += 1;
      return;
    }
    core.addNames(item, design.names);
    automation.record(ctx.issue, store, 'linked', item.id, { by: ctx.currentUser.login });
    added.push(item);
  });
  if (!known.length && !added.length) return refuse(ctx, 'full');
  const todo = sync.files(ctx.issue, added);
  // people who link from Figma look for the issue there, also when somebody deleted its Dev resource before
  if (fromFigma && on(ctx, 'backlinks')) known.forEach((id) => todo.push({ t: 'look', rows: [[ctx.issue.id, id]] }));
  if (added.length) sync.showStatus(ctx, ctx.issue, store, req.later !== true);
  const later = web.WAITS && added.length > 0;
  if (later) save(ctx.issue, store);
  else if (todo.length) check(ctx, store, todo);
  return answer(ctx, { id: added.length ? added[0].id : known[0], known: !added.length, added: added.length, already: known, full: full, since: later ? NEVER : 0 });
}

/** { id, note } or { id, first: true }: what people have to say about a design, and which one the issue shows first. */
function edit(ctx) {
  const req = body(ctx);
  const store = load(ctx.issue);
  const item = core.find(store, String(req.id || ''));
  if (!item) return refuse(ctx, 'gone');
  if (typeof req.note === 'string') item.note = core.clean(req.note, core.MAX_NOTE) || undefined;
  if (req.first === true) core.first(store, item);
  save(ctx.issue, store);
  return answer(ctx);
}

/** { id, later }, see link. */
function unlink(ctx) {
  const req = body(ctx);
  const store = load(ctx.issue);
  const item = core.remove(store, String(req.id || ''));
  if (item) {
    const entry = sync.leave(store, item, on(ctx, 'backlinks') && !isDown(ctx.issue.project, 'entries') ? ctx.issue : null);
    sync.showStatus(ctx, ctx.issue, store, req.later !== true);
    save(ctx.issue, store);
    if (entry && !web.WAITS) sync.start(ctx, { rule: false, files: 0, todo: [sync.dropOf(ctx.issue.id, entry)] });
    // or the scheduled rule does it
    else if (entry) paces.wish(ctx.issue.project);
  }
  answer(ctx);
}

/**
 * What needs a check in an issue that somebody has only opened: { due, left }, see check. All people together have so many checks a minute. What
 * they do not get, the scheduled rule finds out, or the panel asks again. One issue does not get all of them: names and statuses come before
 * pictures, then the files that were checked longest ago, and the others when the panel asks again. sign: { idle, pointer }, see refresh. left:
 * { files, looks, isNew, isMore, fresh }, and fresh is how long ago the last check may be.
 */
function dueNow(ctx, items, since, seen, sign) {
  // the next rounds are only for files that have not had a turn since then, and for missing pictures as long as there is room for them
  const mayDraw = paces.leftFor(ctx, 'same').looks > 0;
  const isEnough = (item) => since > 0 && !(mayDraw && sync.needsPicture(item, Date.now(), false));
  const known = (item) => (isEnough(item) ? askedUntil(item, seen) : knownUntil(item, seen));
  const named = (item) => (since > 0 ? askedUntil(item, seen) : namedUntil(item, seen));
  const isIdle = sign.idle === true;
  const fresh = isIdle || sign.pointer === true ? WEAK_FRESH_MS : FRESH_MS;
  const due = items.filter((item) => !item.checked || (!isWaiting(item, seen) && known(item) < (since || Date.now() - fresh)))
    .sort((a, b) => isBehind(b, seen) - isBehind(a, seen) || named(a) - named(b));
  // designs that nobody has checked yet have no names and no pictures
  if (due.some((item) => !item.checked)) return { due: due, left: { looks: FILE_REQUESTS, isNew: true, fresh: fresh } };
  const left = paces.leftFor(ctx, isIdle ? 'idle' : since ? 'more' : 'first');
  Object.assign(left, { looks: Math.min(left.looks, LOOKS_AT_ONCE), isMore: since > 0, fresh: fresh });
  const keys = unique(due.map((item) => item.key)).slice(0, Math.min(left.files, FILES_AT_ONCE));
  // another round would only find out again that there are new versions
  return { due: left.looks || !since ? due.filter((item) => keys.indexOf(item.key) >= 0) : [], left: left };
}

/**
 * { force, since, look, idle, pointer, later }: force is the Sync button. Without it somebody has opened the issue, or come back to it. pointer:
 * only the pointer has come back to the panel. idle: the issue is only still open. An issue with many files needs several calls: `since` (from the
 * first answer) asks for what was not checked since then, and look tells that it is still because somebody has opened the issue. Nothing more is
 * due when there is no `since` in the answer. later: see link.
 */
function refresh(ctx) {
  const req = body(ctx);
  const store = load(ctx.issue);
  const now = Date.now();
  const since = Number(req.since) || 0;
  const force = req.force === true;
  const isLook = !force && (!since || req.look === true);
  const seen = checks.read(ctx.issue.project);
  if (sync.adoptLinks(ctx, ctx.issue, store).length && web.WAITS) {
    save(ctx.issue, store);
    return answer(ctx, { since: NEVER });
  }
  const { due, left } = isLook ? dueNow(ctx, store.items, since, seen, req) : { due: store.items.filter((item) => force || lastLook(item, seen) < since), left: null };
  if (!due.length || (store.busy && now - store.busy < BUSY_MS)) return answer(ctx);
  const todo = sync.files(ctx.issue, due);
  if (left) paces.spend(ctx, 'files', todo.length);
  if (force) {
    // the Sync button fills an empty field again, and tries again what Figma has refused
    field.refill(ctx, ctx.issue);
    sync.showStatus(ctx, ctx.issue, store, req.later !== true, true);
    due.forEach((item) => { Object.assign(item, { dev: item.dev === 'failed' ? '' : item.dev, devWait: 0, thumbWait: 0 }); });
  }
  return answer(ctx, { since: check(ctx, store, todo, left) - (left ? left.fresh : 0) });
}

function comment(ctx) {
  const req = body(ctx);
  const item = core.find(load(ctx.issue), String(req.id || ''));
  if (!item) return refuse(ctx, 'gone');
  ctx.issue.addComment(core.liveMarkdown(item, req.prototype === true));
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

/** The link points to a section or a page, so it shows the frames in it. */
const isContainer = (item) => CONTAINERS.indexOf(item.type) >= 0;

/** Asks Figma for somebody who looks at a design. */
function ask(ctx, item, request) {
  return api.ask(ctx, ctx.issue.project, api.from(request, item.second), mayUpdate(ctx) ? 0 : READERS_WAIT_MS, turns.heldUntil(ctx));
}

/** The frames that readers of the issue may go through: what the link points to, and nothing beside it. */
function readFrames(ctx, item) {
  if (!item.node) {
    const pages = ask(ctx, item, api.requests.pages(item.key)).document.children || [];
    return pages.reduce((all, page) => all.concat(framesOf(page, core.clean(page.name, 200))), []);
  }
  if (isContainer(item)) {
    const entry = ask(ctx, item, api.requests.children(item.key, [item.node])).nodes[item.node];
    const node = entry && entry.document;
    const inside = node ? framesOf(node, core.clean(node.name, 200)) : [];
    return item.type === 'SECTION' && node ? [frame(node, '')].concat(inside) : inside;
  }
  return [{ id: item.node, name: core.title(item), page: '', status: item.status, w: 0, h: 0 }];
}

const designOf = (ctx, id) => core.find(load(ctx.issue), String(id || ''));

/** Why somebody cannot look into a design now, or ''. */
function obstacle(ctx, item) {
  if (!item) return 'gone';
  if (ctx.currentUser.login === GUEST) return 'guest';
  return isDown(ctx.issue.project, 'figma') ? 'network' : '';
}

function frames(ctx) {
  const item = designOf(ctx, ctx.request.getParameter('id'));
  const problem = obstacle(ctx, item);
  if (problem) return refuse(ctx, problem);
  try {
    const all = readFrames(ctx, item);
    return ctx.response.json({ frames: all.slice(0, MAX_FRAMES), total: all.length });
  } catch (e) {
    return fail(ctx, e);
  }
}

/** May the issue show these nodes? */
const shows = (ctx, item, nodes) => {
  if (!item.node || nodes.every((id) => id === item.node)) return true;
  const allowed = readFrames(ctx, item).map((f) => f.id);
  return nodes.every((id) => allowed.indexOf(id) >= 0);
};

/**
 * id, nodes: addresses of pictures. scale: pixels for one of the design, up to 1 for several frames and up to 2 for a single one, because Figma
 * needs a long time for large pictures. format: jpg for photos.
 */
function images(ctx) {
  const item = designOf(ctx, ctx.request.getParameter('id'));
  const problem = obstacle(ctx, item);
  if (problem) return refuse(ctx, problem);
  const nodes = unique(String(ctx.request.getParameter('nodes') || '').split(',').slice(0, MAX_IMAGES).map(core.nodeId).filter(Boolean));
  if (!nodes.length) return ctx.response.json({ images: {} });
  // a page that was opened before the update from 1.1.0 asks for full instead, and only for one picture
  const wanted = ctx.request.getParameter('full') === 'true' ? 2 : Number(ctx.request.getParameter('scale'));
  const scale = Math.min(Math.max(Math.round(wanted * 100) / 100 || 0.25, 0.05), nodes.length > 1 ? 1 : 2);
  const format = ctx.request.getParameter('format') === 'jpg' ? 'jpg' : 'png';
  try {
    // who may change the issue could link every frame of the file. So Figma, which limits these requests, is asked only for the others
    if (!(isContainer(item) && mayUpdate(ctx)) && !shows(ctx, item, nodes)) return refuse(ctx, 'forbidden');
    return ctx.response.json({ images: ask(ctx, item, api.requests.images(item.key, nodes, scale, format)).images });
  } catch (e) {
    return fail(ctx, e);
  }
}

/**
 * id, node: open comments and annotations of a frame, see remarks.js. One of the two may be missing: `problems` says why, for example
 * because the token lacks the scope for comments.
 */
function readRemarks(ctx) {
  const item = designOf(ctx, ctx.request.getParameter('id'));
  const problem = obstacle(ctx, item);
  if (problem) return refuse(ctx, problem);
  const node = core.nodeId(ctx.request.getParameter('node')) || item.node;
  const problems = {};
  const part = (name, request) => {
    try {
      return ask(ctx, item, request);
    } catch (e) {
      if (!e.figma) throw e;
      problems[name] = { code: e.scope ? 'scope' : e.figma, until: e.until || 0 };
      return null;
    }
  };
  try {
    if (!node) return ctx.response.json({ threads: [], notes: [], more: 0, problems: problems });
    const isInside = isContainer(item) && node !== item.node;
    if (!isInside && !shows(ctx, item, [node])) return refuse(ctx, 'forbidden');
    const file = part('notes', api.requests.layers(item.key, node));
    // this answer names everything around the frame, so nobody has to ask for the frames of the section again
    if (isInside && !(file ? remarks.isIn(file, item.node, node) : shows(ctx, item, [node]))) return refuse(ctx, 'forbidden');
    return ctx.response.json(Object.assign(remarks.read(node, file, part('threads', api.requests.comments(item.key))), { problems: problems }));
  } catch (e) {
    return fail(ctx, e);
  }
}

// ------------------------------------------------------------------ project

function projectDesigns(ctx) {
  const looks = checks.read(ctx.project);
  const rows = [];
  let count = 0;
  // find: it ends with the first issue that is too many
  search.search(ctx.project, { query: 'sort by: updated desc', extensionPropertiesQuery: { fdLinked: 'yes' } }, ctx.currentUser)
    .find((issue) => {
      if (!issue.isVisibleTo(ctx.currentUser)) return false;
      count += 1;
      if (count > MAX_ISSUES) return true;
      const about = { id: issue.id, summary: String(issue.summary || ''), url: issue.url, resolved: !!issue.isResolved };
      load(issue).items.forEach((item) => rows.push({ issue: about, item: view(item, looks) }));
      return false;
    });
  // admin: the page asks for the status and the rules only then, because everybody else gets 403
  ctx.response.json({ rows: rows, more: count > MAX_ISSUES, admin: ctx.currentUser.hasPermission('UPDATE_PROJECT', ctx.project) });
}

/** The field for the status of designs, and which of its values are missing. */
function statusField(ctx) {
  const name = text(ctx, 'statusField');
  const state = { field: name, hasField: false, missing: [] };
  try {
    const target = name && ctx.project.findFieldByName(name);
    state.hasField = !!target;
    if (target && typeof target.findValueByName === 'function') {
      state.missing = Object.keys(field.VALUES).map((status) => field.VALUES[status]).filter((label) => !target.findValueByName(label));
    }
  } catch (e) {
    log('field "' + name + '"', e);
  }
  return state;
}

/** Who the app is in Figma, or why the token does not work. */
function accountOf(ctx, second) {
  const state = { account: '', plan: false, error: '', reason: '', until: 0 };
  try {
    state.account = core.clean(api.ask(ctx, ctx.project, api.from(api.requests.me(), second)).handle, 200);
  } catch (e) {
    if (!e.figma) throw e;
    // a token of a plan belongs to nobody, so Figma does not say whose it is
    if (e.figma === 'forbidden') state.plan = true;
    else Object.assign(state, { error: e.figma, reason: e.reason || '', until: e.until || 0 });
  }
  return state;
}

/** Tells project admins whether the tokens work and the field is ready. */
function projectStatus(ctx) {
  const more = { noEntries: isDown(ctx.project, 'entries'), second: api.hasSecond(ctx) ? accountOf(ctx, true) : null };
  ctx.response.json(Object.assign(statusField(ctx), accountOf(ctx, false), more));
}

/** A project admin asked for the missing values of the field. */
function addValues(ctx) {
  const state = statusField(ctx);
  if (state.missing.length) {
    const target = ctx.project.findFieldByName(state.field);
    state.missing.forEach((label) => target.createValue(label));
  }
  ctx.response.json(statusField(ctx));
}

// ------------------------------------------------------------------ automation

function rules(ctx) {
  ctx.response.json(automation.overview(ctx));
}

/** Answers with the part of the rule that is not right, with the name of a tag that the page has to make first, or with the list. */
function changeRule(ctx) {
  const { wrong, newTag, ownTag } = automation.change(ctx.project, body(ctx));
  if (wrong) {
    ctx.response.code = STATUS[wrong] || STATUS.rule;
    return ctx.response.json({ error: 'rule', part: wrong });
  }
  return ctx.response.json(newTag ? { newTag: newTag } : Object.assign(automation.overview(ctx), { ownTag: ownTag === true }));
}

/** { id, on } */
function turnRule(ctx) {
  const req = body(ctx);
  automation.turn(ctx.project, String(req.id || ''), req.on === true);
  return rules(ctx);
}

/** { id } */
function removeRule(ctx) {
  automation.remove(ctx.project, String(body(ctx).id || ''));
  return rules(ctx);
}

/** Answers like changeRule, also with the code of what kept the message from arriving. */
function testRule(ctx) {
  const problem = automation.test(ctx, body(ctx));
  if (!problem) return ctx.response.json({});
  ctx.response.code = problem === 'do' || problem === 'channel' ? STATUS.rule : STATUS.figma;
  return ctx.response.json({ error: 'rule', part: problem });
}

exports.httpHandler = {
  endpoints: [
    { scope: 'issue', method: 'GET', path: 'designs', permissions: ['READ_ISSUE'], handle: list },
    { scope: 'issue', method: 'POST', path: 'designs/link', permissions: ['UPDATE_ISSUE'], handle: link },
    { scope: 'issue', method: 'POST', path: 'designs/unlink', permissions: ['UPDATE_ISSUE'], handle: unlink },
    { scope: 'issue', method: 'POST', path: 'designs/edit', permissions: ['UPDATE_ISSUE'], handle: edit },
    { scope: 'issue', method: 'POST', path: 'designs/refresh', permissions: ['UPDATE_ISSUE'], handle: refresh },
    { scope: 'issue', method: 'POST', path: 'designs/comment', permissions: ['CREATE_COMMENT'], handle: comment },
    { scope: 'issue', method: 'GET', path: 'designs/frames', permissions: ['READ_ISSUE'], handle: frames },
    { scope: 'issue', method: 'GET', path: 'designs/images', permissions: ['READ_ISSUE'], handle: images },
    { scope: 'issue', method: 'GET', path: 'designs/remarks', permissions: ['UPDATE_ISSUE'], handle: readRemarks },
    { scope: 'issue', method: 'POST', path: 'designs/seen', permissions: ['UPDATE_PROFILE'], handle: markSeen },
    { scope: 'issue', method: 'POST', path: 'designs/look', permissions: ['UPDATE_PROFILE'], handle: keepLook },
    { scope: 'project', method: 'GET', path: 'project/designs', permissions: ['READ_ISSUE'], handle: projectDesigns },
    { scope: 'project', method: 'GET', path: 'project/status', permissions: ['UPDATE_PROJECT'], handle: projectStatus },
    { scope: 'project', method: 'POST', path: 'project/values', permissions: ['UPDATE_PROJECT'], handle: addValues },
    { scope: 'project', method: 'GET', path: 'project/rules', permissions: ['UPDATE_PROJECT'], handle: rules },
    { scope: 'project', method: 'POST', path: 'project/rules', permissions: ['UPDATE_PROJECT'], handle: changeRule },
    { scope: 'project', method: 'POST', path: 'project/rules/turn', permissions: ['UPDATE_PROJECT'], handle: turnRule },
    { scope: 'project', method: 'POST', path: 'project/rules/remove', permissions: ['UPDATE_PROJECT'], handle: removeRule },
    { scope: 'project', method: 'POST', path: 'project/rules/test', permissions: ['UPDATE_PROJECT'], handle: testRule }
  ],
  asyncFunctions: sync.asyncFunctions
};
