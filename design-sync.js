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
 * Design Links – keeps the stored designs of issues up to date. Used by the HTTP handlers (backend.js) and the scheduled
 * rule (sync.js).
 *
 * Checks are chains of requests: YouTrack sends each request after the transaction and calls onAnswer with the answer. So no
 * transaction waits for Figma, and every step reads the issues again and sees what people changed in the meantime.
 *
 * Job, kept as JSON between the steps
 *   { rule, issue, busy, nodeAge, files, steps, todo: [Task], bad, problem }
 *   rule      true for the scheduled rule: it announces, and saves an issue only when something people see has changed
 *   busy      the mark that the panel waits for, see figma-core.js
 *   nodeAge   how old the last look at the frames may be
 *   files     how many of Figma's most limited requests are left
 * Task: { t, … }, see TASKS. rows are pairs [ID of the issue, id of the design], all of one file.
 *
 * Comments and commands are made only by the scheduled rule: it runs as YouTrack's workflow account, so they never depend on
 * the permissions of the person who happened to open the issue. Handlers leave events for it.
 */
const entities = require('@jetbrains/youtrack-scripting-api/entities');
const core = require('./figma-core');
const api = require('./figma-api');

const FIELD_VALUES = { linked: 'Linked', ready: 'Ready for dev', completed: 'Completed' };
const THUMB_WIDTH = 640;
const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;
// Figma keeps pictures of frames for 30 days, and those of files for about two weeks
const THUMB_MAX_AGE_MS = 14 * DAY_MS;
const FILE_THUMB_MAX_AGE_MS = 3 * DAY_MS;
// Dev resources of a whole file belong to its root node
const ROOT_NODE = '0:0';
// YouTrack allows ten async steps in a row
const MAX_STEPS = 9;
const MAX_IDS_LENGTH = 1000;
const MAX_CHECKS = 300;
const ON_ANSWER = 'onFigmaAnswer';

function log(what, error) {
  console.warn('Design Links: ' + what + (error ? ': ' + (error.message || error) : ''));
}

// ------------------------------------------------------------------ settings and stored data

/** A setting without a value is off, as the settings page shows it: YouTrack Server 2025.3 does not apply defaults. */
function on(ctx, name) {
  return !!(ctx.settings && ctx.settings[name] === true);
}

function text(ctx, name) {
  const value = ctx.settings ? ctx.settings[name] : '';
  return typeof value === 'string' ? value.trim() : '';
}

function load(issue) {
  return core.readStore(issue.extensionProperties.fdDesigns);
}

function save(issue, store) {
  const next = JSON.stringify(store);
  if (issue.extensionProperties.fdDesigns !== next) issue.extensionProperties.fdDesigns = next;
  const linked = store.items.length || store.left.length ? 'yes' : null;
  if ((issue.extensionProperties.fdLinked || null) !== linked) issue.extensionProperties.fdLinked = linked;
}

/** What the scheduled rule has to write. Times of checks are not worth an update of every issue; they are in fdChecks. */
function digest(store) {
  return JSON.stringify(store, (name, value) => (name === 'checked' ? value > 0 : name === 'nodeAt' || name === 'version' ? 0 : value));
}

/**
 * What the scheduled rule knows about files, by file key: { c, n, v, w, r }. c, n: last check of the file and of its frames.
 * v: version of the file at that time. w: wait until. r: the wait is a limit of Figma, so that asking earlier is useless.
 */
function readChecks(project) {
  const checks = Object.create(null);
  try {
    const raw = JSON.parse(project.extensionProperties.fdChecks || '{}');
    Object.keys(raw).forEach((key) => { if (raw[key] && typeof raw[key] === 'object') checks[key] = raw[key]; });
  } catch (e) {
    // begins again with an empty list
  }
  return checks;
}

function writeCheck(project, key, values) {
  const checks = readChecks(project);
  checks[key] = Object.assign({}, checks[key], { w: 0, r: 0 }, values);
  const latest = (check) => Math.max(check.c || 0, check.w || 0);
  const kept = {};
  Object.keys(checks).sort((a, b) => latest(checks[b]) - latest(checks[a])).slice(0, MAX_CHECKS).forEach((name) => { kept[name] = checks[name]; });
  project.extensionProperties.fdChecks = JSON.stringify(kept);
}

function unique(list) {
  return list.filter((value, i) => list.indexOf(value) === i);
}

// ------------------------------------------------------------------ the chain

const issueOf = (ctx) => ctx.issue || ctx.load('issue');
const findIssue = (ctx, id) => (issueOf(ctx).id === id ? issueOf(ctx) : entities.Issue.findById(id));

/** Sends the next request of the job, or finishes it. */
function next(ctx, job) {
  while (job.todo.length && job.steps < MAX_STEPS) {
    const request = TASKS[job.todo[0].t].ask(ctx, job, job.todo[0]);
    if (request) {
      job.steps += 1;
      api.send(ctx, request, ON_ANSWER, { issue: issueOf(ctx), job: JSON.stringify(job) });
      return;
    }
    job.todo.shift();
  }
  finish(ctx, job);
}

function finish(ctx, job) {
  if (!job.busy) return;
  const issue = findIssue(ctx, job.issue);
  const store = issue ? load(issue) : null;
  // somebody started another check in the meantime
  if (!store || store.busy !== job.busy) return;
  store.busy = 0;
  store.problem = job.problem || null;
  save(issue, store);
}

/** job: { rule, issue, busy, nodeAge, files, todo } */
function start(ctx, job) {
  Object.assign(job, { steps: 0, bad: '', problem: null });
  const until = api.pausedUntil(issueOf(ctx).project);
  if (!api.hasToken(ctx)) job.problem = { code: 'noToken', until: 0 };
  else if (until) job.problem = { code: 'rate', until: until };
  if (job.problem) finish(ctx, job);
  else next(ctx, job);
}

/** The async function of the handlers and of the scheduled rule: an answer of Figma has arrived. */
function onAnswer(ctx) {
  const job = JSON.parse(ctx.load('job'));
  const task = job.todo.shift();
  const project = issueOf(ctx).project;
  let answer = null;
  let error = null;
  try {
    answer = api.read(ctx.response);
  } catch (e) {
    if (!e.figma) throw e;
    error = e;
    job.problem = { code: e.figma, until: e.until || 0 };
  }
  // these concern every request, all others only this file
  if (error && (error.figma === 'token' || (error.figma === 'rate' && !error.own))) {
    if (error.until) api.pause(project, error.until);
    finish(ctx, job);
    return;
  }
  try {
    TASKS[task.t].done(ctx, job, task, answer, error);
  } catch (e) {
    log('the answer about ' + (task.key || task.t) + ' was not used', e);
    if (task.key) {
      job.todo = job.todo.filter((other) => other.key !== task.key);
      putOff(ctx, job, task.key, {});
    }
  }
  next(ctx, job);
}

/** Changes designs of one file, which may belong to several issues. */
function change(ctx, job, rows, run) {
  const issues = Object.create(null);
  rows.forEach((row) => { (issues[row[0]] = issues[row[0]] || []).push(row[1]); });
  Object.keys(issues).forEach((id) => {
    const issue = findIssue(ctx, id);
    if (!issue) return;
    const store = load(issue);
    const before = digest(store);
    const status = core.overall(store);
    issues[id].forEach((itemId) => {
      const item = core.find(store, itemId);
      if (item) run(item, issue, store);
    });
    if (job.rule) announce(ctx, issue, store);
    // what people chose in the field stays until the status changes in Figma. The project may have got the field after the design
    setField(ctx, issue, store, core.overall(store) === status);
    if (!job.rule || digest(store) !== before) save(issue, store);
  });
}

/** The designs of the rows as they are now. */
function itemsOf(ctx, rows) {
  const stores = Object.create(null);
  const items = [];
  rows.forEach((row) => {
    const issue = findIssue(ctx, row[0]);
    if (!issue) return;
    const item = core.find(stores[row[0]] = stores[row[0]] || load(issue), row[1]);
    if (item) items.push({ row: row, issue: issue, item: item });
  });
  return items;
}

const aboutDesign = (error) => error.figma === 'notFound' || error.figma === 'forbidden';

/** Leaves a file alone for a while after an error. What people do themselves is stopped only by a limit of Figma. */
function putOff(ctx, job, key, error) {
  if (error.own) writeCheck(issueOf(ctx).project, key, { w: error.until, r: 1 });
  else if (job.rule) writeCheck(issueOf(ctx).project, key, { w: Date.now() + (error.figma === 'network' ? HOUR_MS / 3 : HOUR_MS) });
}

/** Only the scheduled rule sees all designs of a file, so only its checks count for all of them. */
function checked(ctx, job, key, values) {
  if (job.rule) writeCheck(issueOf(ctx).project, key, values);
}

/** Takes one of Figma's most limited requests, if there is one left. */
function take(job, request) {
  if (job.files <= 0) return null;
  job.files -= 1;
  return request;
}

/** Groups of rows whose node ids fit into one address. */
function groups(rows, nodeOf) {
  const list = [];
  let length = MAX_IDS_LENGTH;
  rows.forEach((row) => {
    length += nodeOf(row).length + 1;
    if (length > MAX_IDS_LENGTH) {
      list.push([]);
      length = nodeOf(row).length + 1;
    }
    list[list.length - 1].push(row);
  });
  return list;
}

function apply(ctx, job, rows, meta, root) {
  const now = Date.now();
  change(ctx, job, rows, (item, issue, store) => {
    const found = item.node && root ? core.findNode(root, item.node, { modified: '', status: '' }) : undefined;
    const result = core.applyFigma(item, meta, found, now);
    if (!item.node && meta.picture && (!item.thumbAt || item.at > item.thumbAt || now - item.thumbAt > FILE_THUMB_MAX_AGE_MS)) {
      item.thumb = meta.picture;
      item.thumbAt = now;
    }
    note(ctx, store, item, result, now);
  });
}

const TASKS = {
  /** { key, rows }: is the file new? */
  meta: {
    ask: (ctx, job, task) => {
      const check = readChecks(issueOf(ctx).project)[task.key];
      if (!check || !check.r || check.w <= Date.now()) return api.requests.meta(task.key);
      job.problem = { code: 'rate', until: check.w };
      return null;
    },
    done: (ctx, job, task, answer, error) => {
      const now = Date.now();
      if (error) {
        if (!aboutDesign(error)) {
          putOff(ctx, job, task.key, error);
          return;
        }
        job.problem = null;
        change(ctx, job, task.rows, (item) => core.setError(item, error.figma, now));
        checked(ctx, job, task.key, { c: now });
        return;
      }
      const file = answer.file || {};
      const meta = {
        name: String(file.name || ''), version: String(file.version || ''), at: file.last_touched_at || '', picture: String(file.thumbnail_url || ''),
        by: file.last_touched_by && file.last_touched_by.handle ? String(file.last_touched_by.handle) : ''
      };
      const check = readChecks(issueOf(ctx).project)[task.key] || {};
      const frames = itemsOf(ctx, task.rows).filter((one) => one.item.node);
      // marking a frame as ready for development may leave the version alone, so frames are looked at from time to time
      // a frame that was gone is still gone while the file has the same version
      const lost = (item) => item.err === 'notFound' && check.v === meta.version && !!check.n;
      const look = frames.some(({ item }) => !item.nodeAt || (!!item.err && !lost(item)) || (item.version !== meta.version && check.v !== meta.version) ||
        now - Math.max(item.nodeAt, check.n || 0) >= job.nodeAge);
      const end = { t: 'end', key: task.key, rows: task.rows, version: meta.version, look: look };
      if (!look) {
        const gone = frames.filter(({ item }) => item.err).map((one) => one.row.join(' '));
        apply(ctx, job, task.rows.filter((row) => gone.indexOf(row.join(' ')) < 0), meta);
        job.todo.unshift(end);
        return;
      }
      const inFrames = frames.map((one) => one.row);
      const ids = Object.create(null);
      frames.forEach((one) => { ids[one.row.join(' ')] = one.item.node; });
      const others = task.rows.filter((row) => !ids[row.join(' ')]);
      if (others.length) apply(ctx, job, others, meta);
      const parts = groups(inFrames, (row) => ids[row.join(' ')])
        .map((rows) => ({ t: 'nodes', key: task.key, rows: rows, ids: unique(rows.map((row) => ids[row.join(' ')])), meta: meta }));
      job.todo = parts.concat(end, job.todo);
    }
  },

  /** { key, rows, ids, meta, plain, again }: name, status and last change of frames. */
  nodes: {
    ask: (ctx, job, task) => {
      const wanted = task.plain ? api.requests.children(task.key, task.ids) : api.requests.nodes(task.key, task.ids);
      const request = task.again ? wanted : take(job, wanted);
      // the file waits for the next run
      if (!request) job.bad = task.key;
      return request;
    },
    done: (ctx, job, task, answer, error) => {
      if (error && error.code === 400 && !task.plain) {
        // two of the parameters are not in Figma's documentation; without them the time of the last change is the one of the file
        job.problem = null;
        job.todo.unshift(Object.assign(task, { plain: true }));
        return;
      }
      if (error && !aboutDesign(error)) {
        job.bad = task.key;
        putOff(ctx, job, task.key, error);
        // the name is better than nothing. Not more: a design counts as checked only when its status is known
        change(ctx, job, task.rows, (item) => { if (!item.checked) item.file = core.clean(task.meta.name, 300) || item.file; });
        return;
      }
      job.problem = null;
      let root = (!error && answer.document) || {};
      if (!error && task.plain) {
        const nodes = answer.nodes || {};
        root = { children: Object.keys(nodes).map((id) => nodes[id] && nodes[id].document).filter(Boolean) };
      }
      // a frame inside another linked frame may be missing, because the answer has no children. Alone it is there, or it is gone
      const missing = error || task.plain ? [] : itemsOf(ctx, task.rows).filter(({ item }) => !core.findNode(root, item.node, { modified: '', status: '' }));
      const absent = missing.map((one) => one.row.join(' '));
      const there = task.rows.filter((row) => absent.indexOf(row.join(' ')) < 0);
      if (!missing.length || !there.length) {
        apply(ctx, job, task.rows, task.meta, root);
        return;
      }
      apply(ctx, job, there, task.meta, root);
      job.todo.unshift(Object.assign({}, task, { rows: missing.map((one) => one.row), ids: unique(missing.map((one) => one.item.node)), again: true }));
    }
  },

  /** { key, rows, version, look }: no request. Notes the check, and asks for what the designs of the file still need. */
  end: {
    ask: (ctx, job, task) => {
      if (job.bad === task.key) return null;
      const now = Date.now();
      checked(ctx, job, task.key, task.look ? { c: now, n: now, v: task.version } : { c: now, v: task.version });
      const all = itemsOf(ctx, task.rows);
      const more = [];
      const due = all.filter(({ item }) => item.node && item.checked && !item.err &&
        (!item.thumbAt || item.at > item.thumbAt || now - item.thumbAt > THUMB_MAX_AGE_MS));
      if (due.length) {
        const nodes = Object.create(null);
        due.forEach((one) => { nodes[one.row.join(' ')] = one.item.node; });
        // what does not fit is still due at the next check
        const rows = groups(due.map((one) => one.row), (row) => nodes[row.join(' ')])[0];
        const widest = due.reduce((max, one) => Math.max(max, one.item.w || 0), 0);
        const scale = widest ? Math.min(Math.max(THUMB_WIDTH / widest, 0.05), 2) : 0.5;
        more.push({ t: 'images', key: task.key, rows: rows, ids: unique(rows.map((row) => nodes[row.join(' ')])), scale: Math.round(scale * 100) / 100 });
      }
      all.forEach((one) => {
        if (unknown(ctx, one.item)) more.push({ t: 'adopt', rows: [one.row] });
        else if (backlink(ctx, one.issue, one.item)) more.push({ t: 'dev', rows: [one.row] });
        else if (!on(ctx, 'backlinks') && one.item.dev && one.item.dev !== 'failed') more.push({ t: 'retire', rows: [one.row] });
      });
      // the task itself goes when `ask` returns nothing
      job.todo.splice.apply(job.todo, [1, 0].concat(more));
      return null;
    }
  },

  /** { key, rows, ids, scale }: previews of frames. */
  images: {
    ask: (ctx, job, task) => take(job, api.requests.images(task.key, task.ids, task.scale)),
    done: (ctx, job, task, answer, error) => {
      if (error) {
        // names and statuses are worth keeping without a new picture
        putOff(ctx, job, task.key, error);
        if (!error.own) job.problem = null;
        return;
      }
      const pictures = answer.images || {};
      change(ctx, job, task.rows, (item) => {
        // Figma cannot draw hidden or empty frames. The picture of the file would show more than was linked
        item.thumb = pictures[item.node] ? String(pictures[item.node]) : '';
        item.thumbAt = Date.now();
      });
    }
  },

  /** { rows: [row] }: adds the issue to the Dev resources of a design, or changes the entry. */
  dev: {
    ask: (ctx, job, task) => {
      const one = itemsOf(ctx, task.rows)[0];
      const entry = one && backlink(ctx, one.issue, one.item);
      if (!entry) return null;
      task.about = entry.about;
      return isEntry(one.item) ? api.requests.changeDevResource(one.item.dev, entry.name, entry.url)
        : api.requests.addDevResource(one.item.main, one.item.node || ROOT_NODE, entry.name, entry.url);
    },
    done: (ctx, job, task, answer, error) => {
      job.problem = null;
      change(ctx, job, task.rows, (item, issue, store) => {
        // the entry stays as it was, maybe with a summary that must not be there any more, so it is tried again
        const refused = () => Object.assign(item, { devWait: Date.now() + 6 * HOUR_MS, devNot: task.about });
        if (error) {
          log('no Dev resource for ' + issue.id, error);
          // no connection or trouble at Figma: the next check tries again
          if (error.figma === 'rate' || error.figma === 'network' || error.code >= 500) return;
          if (!item.dev) item.dev = 'failed';
          else if (error.figma !== 'notFound') refused();
          else item.devFor = task.about;
          return;
        }
        const problem = answer.errors && answer.errors[0] ? String(answer.errors[0].error) : '';
        if (isEntry(item)) {
          if (problem) log('the Dev resource of ' + issue.id + ' was not changed', problem);
          if (/already|duplicate/i.test(problem)) {
            // the issue has a new address, and the design has an entry with it already. The old one has to go
            const left = leave(store, item);
            if (left) job.todo.unshift(left(issue));
            return;
          }
          // an entry that somebody deleted in Figma stays deleted
          if (problem && !/not.?found|exist/i.test(problem)) {
            refused();
            return;
          }
        } else {
          const created = answer.links_created && answer.links_created[0];
          item.dev = created ? String(created.id) : /already|exist|duplicate/i.test(problem) ? 'exists' : 'failed';
          if (item.dev === 'failed') log('no Dev resource for ' + issue.id, problem);
          if (item.dev === 'exists') job.todo.unshift({ t: 'adopt', rows: task.rows });
        }
        item.devFor = task.about;
        item.devWait = 0;
      });
    }
  },

  /**
   * { rows: [row] }: Figma has an entry for this issue already, from an earlier installation or a request without an answer.
   * The app takes it over if it carries the name that the app gives. An entry that a person made stays as it is. Until Figma
   * has answered, every check asks again: the old entry may show a summary that must not be there.
   */
  adopt: {
    ask: (ctx, job, task) => {
      const one = itemsOf(ctx, task.rows)[0];
      return one && one.item.dev === 'exists' ? api.requests.devResources(one.item.main, one.item.node || ROOT_NODE) : null;
    },
    done: (ctx, job, task, answer, error) => {
      job.problem = null;
      if (error && !aboutDesign(error)) return;
      change(ctx, job, task.rows, (item, issue, store) => {
        if (error) {
          Object.assign(item, { devWait: Date.now() + 6 * HOUR_MS, devNot: item.devFor });
          return;
        }
        const mine = entriesAt(answer, item.node).filter((r) => isOurs(r, item.devFor))[0];
        if (mine) {
          // it may be on the list of those that have to go, from the time before the design was linked again
          store.left = store.left.filter((entry) => entry.main !== item.main ||
            !(entry.dev === String(mine.id) || (entry.dev === 'exists' && entry.node === item.node && isOurs(mine, entry.devFor))));
          item.devFor = mine.url + ' ' + mine.name;
        }
        item.dev = mine ? String(mine.id) : 'other';
        // an old summary goes at once
        if (backlink(ctx, issue, item)) job.todo.unshift({ t: 'dev', rows: task.rows });
      });
    }
  },

  /** { rows: [row] }: somebody links from Figma again. Is the entry still there? */
  look: {
    ask: (ctx, job, task) => {
      const one = itemsOf(ctx, task.rows)[0];
      if (!one || !on(ctx, 'backlinks')) return null;
      return api.requests.devResources(one.item.main, one.item.node || ROOT_NODE);
    },
    done: (ctx, job, task, answer, error) => {
      job.problem = null;
      if (error) return;
      change(ctx, job, task.rows, (item, issue) => {
        if (entriesAt(answer, item.node).some((r) => r.id === item.dev || r.url === issue.url)) return;
        item.dev = '';
        job.todo.unshift({ t: 'dev', rows: task.rows });
      });
    }
  },

  /** { rows: [row] }: no request. The setting was switched off, so the entry has to go. */
  retire: {
    ask: (ctx, job, task) => {
      change(ctx, job, task.rows, (item, issue, store) => {
        const left = leave(store, item);
        if (left) job.todo.splice(1, 0, left(issue));
      });
      return null;
    }
  },

  /** { issue, main, dev }: deletes an entry of store.left. */
  drop: {
    ask: (ctx, job, task) => {
      const issue = findIssue(ctx, task.issue);
      const entry = issue && entryOf(load(issue), task);
      if (!entry) return null;
      // Figma said once that the entry was there already, without its id
      return entry.dev === 'exists' ? api.requests.devResources(entry.main, entry.node || ROOT_NODE) : api.requests.removeDevResource(entry.main, entry.dev);
    },
    done: (ctx, job, task, answer, error) => {
      const issue = findIssue(ctx, task.issue);
      const store = issue ? load(issue) : null;
      const entry = store && entryOf(store, task);
      job.problem = null;
      if (!entry) return;
      const mine = !error && entry.dev === 'exists' && entriesAt(answer, entry.node).filter((r) => isOurs(r, entry.devFor))[0];
      if (mine) {
        entry.dev = String(mine.id);
        job.todo.unshift({ t: 'drop', issue: task.issue, main: entry.main, dev: entry.dev });
      } else if (!error || error.figma === 'notFound' || Date.now() - entry.at > 30 * DAY_MS) {
        store.left = store.left.filter((other) => other !== entry);
      } else {
        log('a Dev resource of ' + issue.id + ' is still in Figma', error);
        entry.wait = Date.now() + 6 * HOUR_MS;
      }
      save(issue, store);
    }
  }
};

// ------------------------------------------------------------------ Dev resources

/** YouTrack Server without a base URL calls itself localhost. Such an address helps nobody in Figma. */
function hasAddress(issue) {
  return /^https?:\/\/(?!localhost\b|127\.)/i.test(String(issue.url || ''));
}

const isEntry = (item) => !!item.dev && ['failed', 'exists', 'other'].indexOf(item.dev) < 0;

/** The Dev resources of one node. The same issue may be linked to other nodes of the file, too. */
const entriesAt = (answer, node) => (answer.dev_resources || []).filter((r) => !r.node_id || r.node_id === (node || ROOT_NODE));

/** Entries of the app are called "[ID]" or "[ID] summary". devFor: the address and the name when the app sent them; the issue may have moved since. */
function isOurs(resource, devFor) {
  const known = /^(\S+) (\[[^\]]+\])/.exec(devFor || '');
  return !!known && resource.url === known[1] && String(resource.name || '').indexOf(known[2]) === 0;
}

const refusedLately = (item, about) => item.devWait > Date.now() && item.devNot === about;

/** Figma has an entry already, and nobody has seen yet whose it is. */
const unknown = (ctx, item) => on(ctx, 'backlinks') && item.dev === 'exists' && !item.err && !refusedLately(item, item.devFor);

function isRestricted(entity) {
  return !!entity.permittedGroup || (!!entity.permittedGroups && entity.permittedGroups.isNotEmpty()) ||
    (!!entity.permittedUsers && entity.permittedUsers.isNotEmpty());
}

/**
 * The entry that the design should have, or null when there is nothing to do. It changes with the summary, the ID and the
 * address of the issue. Everybody who can open the file sees it, so restricted issues appear without their summary.
 */
function backlink(ctx, issue, item) {
  if (!on(ctx, 'backlinks') || item.dev === 'failed' || item.err || !item.checked) return null;
  if (!hasAddress(issue)) {
    log('no Dev resource for ' + issue.id + ', because the base URL of YouTrack is not set');
    return null;
  }
  const name = core.cut('[' + issue.id + ']' + (isRestricted(issue) ? '' : ' ' + String(issue.summary || '')), 250);
  const about = issue.url + ' ' + name;
  return item.dev && (item.devFor === about || refusedLately(item, about)) ? null : { name: name, url: issue.url, about: about };
}

const entryOf = (store, task) => store.left.filter((entry) => entry.main === task.main && entry.dev === task.dev && !(entry.wait > Date.now()))[0];

/** Two links to the same frame, for example to the design and to the prototype, share one entry. */
const isShared = (store, item) => store.items.some((other) => other !== item && other.main === item.main && other.node === item.node &&
  (other.dev === 'exists' || (isEntry(other) && (other.dev === item.dev || item.dev === 'exists'))));

/** Puts the entry of a design on the list of those that have to go. Returns the task for it, or null when no entry has to go. */
function leave(store, item) {
  if (!item.dev || item.dev === 'failed') return null;
  if (item.dev === 'other' || isShared(store, item)) {
    Object.assign(item, { dev: '', devFor: '', devWait: 0 });
    return null;
  }
  const entry = { main: item.main, node: item.node, dev: item.dev, devFor: item.devFor, at: Date.now(), wait: 0 };
  store.left = store.left.concat(entry).slice(-core.MAX_DESIGNS);
  item.dev = '';
  item.devFor = '';
  item.devWait = 0;
  return (issue) => ({ t: 'drop', issue: issue.id, main: entry.main, dev: entry.dev });
}

// ------------------------------------------------------------------ YouTrack

/**
 * Links in the description of an issue without stored designs. YouTrack makes a new issue from its draft and drops what the
 * rule in autolink.js has stored meanwhile, so the panel asks for them when somebody opens the issue. Only people who may
 * update issues can write a description, or the reporter; so it is enough to look at the reporter.
 */
function unstored(ctx, issue) {
  if (!on(ctx, 'autoLink') || issue.isReported === false || issue.extensionProperties.fdDesigns) return [];
  const writer = issue.reporter;
  return writer && writer.hasPermission('UPDATE_ISSUE', issue.project) ? core.findLinks(issue.description) : [];
}

/** Remembers what the scheduled rule has to announce, if the settings ask for it. */
function note(ctx, store, item, result, now) {
  if (result.ready && (on(ctx, 'commentOnReady') || text(ctx, 'readyCommand'))) {
    core.addEvent(store, 'ready', item.id, now);
  } else if (result.changed && item.status === 'ready' && on(ctx, 'commentOnChange')) {
    core.addEvent(store, 'changed', item.id, now);
  }
}

/**
 * Writes the status to the custom field. unchanged: the status is the same as before, so the app writes only into a field that
 * it has not used yet, and what people chose or emptied stays. The app never adds values by itself; a project admin can do that
 * in the All designs tab.
 */
function setField(ctx, issue, store, unchanged) {
  const name = text(ctx, 'statusField');
  if (!name) return;
  try {
    const field = issue.project.findFieldByName(name);
    if (!field) {
      store.filled = '';
      return;
    }
    // somebody may delete the field and make another one with the same name
    const used = name + ' ' + (field.typeName || '');
    const label = FIELD_VALUES[core.overall(store)] || null;
    const now = issue.fields[name];
    const current = (now && typeof now === 'object' ? now.name : now) || null;
    if (label && current === label) store.filled = used;
    if (current === label || (unchanged && store.filled === used)) return;
    const value = label && typeof field.findValueByName === 'function' ? field.findValueByName(label) || null : label;
    if (unchanged && !value) return;
    store.filled = '';
    if (value || current) issue.fields[name] = value;
    if (value) store.filled = used;
  } catch (e) {
    log('the field "' + name + '" of ' + issue.id + ' was not set', e);
  }
}

/** Comments and commands for what happened. Only for the scheduled rule. */
function announce(ctx, issue, store) {
  const events = store.events;
  if (!events.length) return;
  store.events = [];
  let ready = false;
  events.forEach((event) => {
    const item = core.find(store, event.id);
    if (!item || item.status !== 'ready') return;
    const link = '[' + core.plain(core.title(item)) + '](' + item.url + ')';
    const by = item.by ? ' Last change by ' + core.plain(item.by) + '.' : '';
    if (event.type === 'ready') {
      ready = true;
      if (on(ctx, 'commentOnReady')) issue.addComment('Figma design ' + link + ' is ready for development.');
    } else if (on(ctx, 'commentOnChange')) {
      issue.addComment('Figma design ' + link + ' changed after it was marked as ready for development.' + by);
    }
  });
  const command = text(ctx, 'readyCommand');
  if (ready && command && !issue.isResolved) {
    try {
      issue.applyCommand(command);
    } catch (e) {
      log('the command "' + command + '" failed for ' + issue.id, e);
    }
  }
}

const asyncFunctions = {};
asyncFunctions[ON_ANSWER] = onAnswer;

module.exports = {
  FIELD_VALUES: FIELD_VALUES,
  asyncFunctions: asyncFunctions,
  start: start,
  load: load,
  save: save,
  readChecks: readChecks,
  leave: leave,
  isRestricted: isRestricted,
  unstored: unstored,
  setField: setField,
  announce: announce,
  unique: unique,
  on: on,
  text: text,
  log: log
};
