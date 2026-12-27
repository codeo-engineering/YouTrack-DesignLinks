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
 *   { rule, more, look, issue, busy, files, taken, lacks, began, steps, asked, waited, todo: [Task], parts, second, bad, seen, refused, late, mute, problem }
 *   rule      true for the scheduled rule: it saves an issue only when something people see has changed. Its chains take turns, see turns.js
 *   more      true when the rule has more to do than there are tasks in this job
 *   look      true when somebody has only opened the issue
 *   busy      the mark that the panel waits for, see figma-core.js
 *   files     how many of Figma's most limited requests are left. taken: how many it has sent. lacks: true when it had none left for something
 *   parts     what the next answer has to contain, see figma-api.js
 *   second    the second Figma account asks. Trouble with its token stops nobody else
 *   bad       key of a file about which there is nothing more to ask now. seen: of the last one whose frames were asked for
 *   refused   how often Figma has refused the token
 *   late      the last answer did not come in time, or not from Figma. doubt: { key, figma } of the file, if it was the first one
 *   asked     when the last request went out. waited: how long the job has waited for answers that never came
 *   mute      the token may not write Dev resources, so nobody asks for them
 * Task: { t, … }, see TASKS. rows are pairs [ID of the issue, id of the design], all of one file. idle: it is no reason for another chain in
 * the next minute. isNews: the file has a new version.
 *
 * What happens to designs goes to the automation of the project, see automation.js, and so does a new status for the custom field.
 */
const core = require('./figma-core');
const api = require('./figma-api');
const automation = require('./automation');
const checks = require('./checks');
const field = require('./status-field');
const paces = require('./paces');
const turns = require('./turns');
const web = require('./web');
const { findIssue, isBefore, isDown, isRestricted, issueOf, load, log, on, save, setDown, unique } = require('./common');

// wide enough for the large previews of the panel
const THUMB_WIDTH = 960;
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
// Figma keeps pictures of frames for 30 days, and those of files for about two weeks
const THUMB_MAX_AGE_MS = 14 * DAY_MS;
const FILE_THUMB_MAX_AGE_MS = 3 * DAY_MS;
const GONE_AGE_MS = HOUR_MS / 2;
// when nobody answers for Figma, the scheduled rule tries again with its next run
const DOWN_MS = 4 * MINUTE_MS;
// and a file for which nobody has answered waits so long at first
const DOUBT_MS = 5 * MINUTE_MS;
// Dev resources of a whole file belong to its root node
const ROOT_NODE = '0:0';
// YouTrack allows ten async steps in a row, and the chains of the scheduled rule begin with one that sends nothing. Scripts that wait for
// the answers also have to come to an end in time
const MAX_STEPS = 9;
const MAX_RUN_MS = 45 * 1000;
const MAX_IDS_LENGTH = 1000;
const MAX_PICTURES = 40;
// while somebody changes a frame, its picture is drawn when it has rested for some time, or when the last one is so old
const REST_MS = 90 * 1000;
const WORK_MS = 5 * MINUTE_MS;
// so often a day it is news at once that a design is ready or completed. After that it has to rest first
const MAX_NEWS = 10;
// after that nothing more goes out with a token that Figma refuses
const MAX_REFUSED = 3;
const MAX_LEFT = 2000;
const MAX_LEFT_OF_ISSUE = 200;
const ON_ANSWER = { name: 'onFigmaAnswer', run: (ctx) => onAnswer(ctx) };

/** What the scheduled rule has to write. Times of checks are not worth an update of every issue; they are in checks.js. */
function digest(store) {
  return JSON.stringify(store, (name, value) => (name === 'checked' || name === 'nodeAt' ? value > 0 : name === 'version' ? 0 : value));
}

// ------------------------------------------------------------------ the chain

const projectOf = (ctx) => issueOf(ctx).project;

const isAboutEntry = (task) => ['dev', 'adopt', 'look', 'drop'].indexOf(task.t) >= 0;

/**
 * When somebody has opened an issue, the app first asks for the versions of all its files. Then it looks at the frames of those that have changed,
 * and asks for their pictures. The other files come after that, because a status can change without a new version, and the entries are the last.
 */
const rankOf = (task) => (task.t === 'meta' ? 0 : task.isNews ? (task.t === 'images' ? 2 : 1) : isAboutEntry(task) ? 4 : 3);

/** There is more to do about a file: first of all, or when somebody waits, see rankOf. */
function queue(job, tasks) {
  if (job.look !== true) job.todo = tasks.concat(job.todo);
  else job.todo = [0, 1, 2, 3, 4].reduce((list, rank) => list.concat(job.todo.concat(tasks).filter((task) => rankOf(task) === rank)), []);
}

/** Sends the next request of the job, or finishes it. limit: { until }, Figma wants no more requests now. What needs none can still be done. */
function next(ctx, job, limit) {
  // an administrator can remove the token while the app waits for an answer
  if (job.todo.length && !api.hasToken(ctx)) {
    job.problem = { code: 'noToken', until: 0 };
    finish(ctx, job, true);
    return;
  }
  const isInTime = job.rule ? turns.goOn(ctx, turns.CHECK, projectOf(ctx), job) : !(web.WAITS && Date.now() - job.began > MAX_RUN_MS);
  const mayAsk = !limit && job.steps < MAX_STEPS && isInTime;
  while (job.todo.length && (mayAsk || TASKS[job.todo[0].t].isFree)) {
    // a file needs a second request for its frames, and the next run would begin with the first one again
    if (job.rule && job.steps === MAX_STEPS - 1 && job.todo[0].t === 'meta') break;
    const request = job.mute && isAboutEntry(job.todo[0]) ? null : TASKS[job.todo[0].t].ask(ctx, job, job.todo[0], mayAsk);
    if (request) {
      if (job.rule) turns.send(ctx);
      job.steps += 1;
      job.asked = Date.now();
      job.parts = request.parts;
      job.second = request.second === true;
      api.send(ctx, request, ON_ANSWER, { issue: issueOf(ctx), job: JSON.stringify(job) });
      return;
    }
    job.todo.shift();
  }
  stop(ctx, job, job.todo.length ? limit : null);
}

/** Finishes a job in which something may be left to do. limit: see next. */
function stop(ctx, job, limit) {
  const rest = job.todo.filter((task) => task.t === 'nodes')[0];
  if (rest) stopAt(ctx, job, rest, !!limit);
  job.todo.filter((task) => task.t === 'images').forEach((task) => waitForPictures(ctx, job, task));
  if (limit) job.problem = { code: 'rate', until: limit.until };
  finish(ctx, job, !!limit);
}

/**
 * This run asks for no more frames of the file. The next one goes on here: behind the files that wait longer, or soon if it was a limit. When
 * it has asked for none, the file keeps its place.
 */
function stopAt(ctx, job, task, isLimit) {
  if (job.bad === task.key) return;
  // the file is still due, but none has been due for a shorter time
  if (job.seen === task.key) checked(ctx, job, task.key, Object.assign({ p: task.ids[0], o: task.since }, isLimit ? null : { c: task.due - 1 }));
  job.more = job.more || !task.idle;
  job.bad = task.key;
}

/** The next check of the file goes on with its pictures. When all its issues are resolved, that would be tomorrow, so it is still due. */
function waitForPictures(ctx, job, task) {
  if (task.idle) checked(ctx, job, task.key, { c: task.due - 1 });
}

/** isShut: Figma answers nothing now, so what is left has to wait until the project has its turn again. */
function finish(ctx, job, isShut) {
  if (job.rule) turns.end(ctx, turns.CHECK, projectOf(ctx), job, !isShut && (job.more || job.todo.some((task) => !task.idle)));
  if (!job.busy) return;
  const issue = findIssue(ctx, job.issue);
  const store = issue ? load(issue) : null;
  // somebody started another check in the meantime
  if (!store || store.busy !== job.busy) return;
  store.busy = 0;
  store.problem = job.problem || null;
  save(issue, store);
}

/** job: { rule, more, look, issue, busy, files, todo }. look: somebody has only opened the issue, 'new': it has designs that nobody has checked yet */
function start(ctx, job) {
  const project = projectOf(ctx);
  const until = api.pausedUntil(project, job.rule);
  // who links a design or clicks Sync may find out that there is a connection again, or that the token is a better one
  const isCareful = job.rule || job.look;
  const mute = isCareful && isDown(project, 'entries');
  Object.assign(job, {
    taken: 0, lacks: false, began: Date.now(), steps: 0, waited: 0, bad: '', seen: '', refused: 0, late: false, doubt: null, mute: mute, problem: null
  });
  if (!api.hasToken(ctx)) job.problem = { code: 'noToken', until: 0 };
  else if (until) {
    job.problem = { code: 'rate', until: until };
    // people have used up the limit, so the scheduled rule comes first when the pause is over
    if (job.rule) api.pause(project, until, true);
  } else if (job.rule ? turns.isSilent(ctx, turns.FIGMA) : job.look && (isDown(project, 'figma') || turns.isQuiet(ctx, turns.FIGMA))) job.problem = { code: 'network', until: 0 };
  if (job.problem) finish(ctx, job, true);
  else next(ctx, job);
}

/** The async function of the handlers and of the scheduled rule: an answer of Figma has arrived. */
function onAnswer(ctx) {
  const project = projectOf(ctx);
  const job = JSON.parse(ctx.load('job'));
  const task = job.todo.shift();
  let answer = null;
  let error = null;
  try {
    answer = api.read(ctx.response, job.parts);
  } catch (e) {
    if (!e.figma) throw e;
    error = e;
    job.problem = { code: e.figma, until: e.until || 0 };
  }
  // for these the rule competes with people in the viewer
  const isScarce = job.rule && (task.t === 'nodes' || task.t === 'images');
  // a limit concerns every request, and mostly a refused token does, too. All others are only about this file
  if (error && error.figma === 'rate' && !error.own) {
    api.pause(project, error.until, job.rule);
    if (job.rule && task.t === 'meta') turns.slowDown(ctx, error.until);
    else if (job.rule) turns.tighten(ctx);
    if (isScarce) turns.hold(ctx, project, error.until);
    if (task.key) {
      // it may be the limit of the plan in which this file lives, and then the others must not wait behind it
      const check = checks.read(project)[task.key] || {};
      checked(ctx, job, task.key, check.l > Math.max(check.c || 0, check.t || 0) ? { t: Date.now() } : { l: Date.now() });
    }
    job.todo.unshift(task);
    stop(ctx, job, error);
    return;
  }
  if (isScarce) turns.loosen(project);
  if (error && error.figma === 'token' && task.key && !job.second) {
    // or somebody does not allow tokens for this file. Then the others must not wait behind it
    checked(ctx, job, task.key, { t: Date.now() });
    job.todo = job.todo.filter((other) => other.key !== task.key);
    job.refused += 1;
    if (job.rule && job.refused < MAX_REFUSED) next(ctx, job);
    else finish(ctx, job);
    return;
  }
  if (isAboutEntry(task) && !job.second) {
    // a token without the right to write Dev resources can do everything else. Project admins see it in the All designs tab
    // or somebody does not allow tokens for this file. Then the entries of the others must not wait behind it
    job.mute = !!error && error.figma === 'token' && (!!error.scope || task.t === 'dev');
    if (job.mute || (!error && isDown(project, 'entries'))) setDown(project, 'entries', job.mute ? HOUR_MS : 0);
  }
  const isSilent = !!error && !!error.silent;
  if (!isSilent && isDown(project, 'figma')) setDown(project, 'figma', 0);
  if (isSilent) job.waited += Math.max(Date.now() - job.asked, 0);
  // nobody answers for Figma, or something else does. But one file may be too large for the time that YouTrack waits, and pictures may need
  // longer, too. A firewall may stop only the requests that write entries. A single answer to `meta` that is missing is no reason to stop
  // either: the next one tells whether it was about the file
  const isTrouble = isSilent || (!!error && task.t === 'meta' && (error.figma === 'network' || error.code >= 500));
  const isDead = isTrouble && !((!isSilent || error.late || isAboutEntry(task)) && (task.t === 'images' || !job.late));
  const isDoubt = isTrouble && !isDead && task.t === 'meta';
  const isKnown = (isDoubt || isAboutEntry(task)) && turns.silentSince(ctx, turns.FIGMA) > 0;
  if (error) Object.assign(error, { isOut: isDead || (isTrouble && isKnown), isDoubt: isDoubt });
  if (!isTrouble && job.doubt) putOff(ctx, job, job.doubt.key, job.doubt);
  if (task.t !== 'images') Object.assign(job, { late: isTrouble, doubt: isDoubt ? { key: task.key, figma: error.figma } : null });
  if (isDead) turns.hear(ctx, turns.FIGMA, false);
  else if (!isTrouble && turns.silentSince(ctx, turns.FIGMA)) turns.hear(ctx, turns.FIGMA, true);
  try {
    TASKS[task.t].done(ctx, job, task, answer, error);
  } catch (e) {
    log('the answer about ' + (task.key || task.t) + ' was not used', e);
    if (task.key) {
      job.todo = job.todo.filter((other) => other.key !== task.key);
      putOff(ctx, job, task.key, {});
    }
  }
  if (isDead) {
    if (isSilent) {
      setDown(project, 'figma', DOWN_MS);
      job.problem = { code: 'network', until: 0 };
    }
    finish(ctx, job, true);
    return;
  }
  // another check may have met the limit in the meantime
  const until = api.pausedUntil(project, job.rule);
  next(ctx, job, until ? { until: until } : null);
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
    issues[id].forEach((itemId) => {
      const item = core.find(store, itemId);
      if (item) run(item, issue, store);
    });
    if (field.isDue(ctx, issue, store)) automation.recordStatus(store);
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

/** Did the second account open the file last? */
const isSecond = (ctx, rows) => api.hasSecond(ctx) && itemsOf(ctx, rows).some(({ item }) => item.second > 0);

/** Leaves a file alone for a while after an error. What people do themselves is stopped only by a limit of Figma. */
function putOff(ctx, job, key, error) {
  const project = projectOf(ctx);
  const longest = error.figma === 'network' ? HOUR_MS / 3 : HOUR_MS;
  // it is not about this file
  if (error.isOut) return;
  if (error.own) checks.write(project, key, { w: error.until, r: 1 });
  else if (job.rule) {
    // maybe it is over in a moment, so it waits longer each time
    const times = Number((checks.read(project)[key] || {}).f) || 0;
    checks.write(project, key, { w: Date.now() + Math.min(DOUBT_MS * Math.pow(2, times), longest), f: Math.min(times + 1, 9) });
  }
}

/** Only the scheduled rule sees all designs of a file, so only its checks count for all of them. */
function checked(ctx, job, key, values) {
  if (job.rule) checks.write(projectOf(ctx), key, values);
}

/**
 * Takes one of Figma's most limited requests, if there is one left. When many people open issues in the same second, others may have taken it.
 * isNews: it is about a file with a new version.
 */
function take(ctx, job, request, isNews) {
  if (job.files <= 0 || (job.look === true && !paces.leftFor(ctx, isNews ? 'first' : 'same').looks)) {
    job.lacks = true;
    return null;
  }
  job.files -= 1;
  job.taken += 1;
  if (job.rule) turns.take(ctx);
  if (job.look) paces.spend(ctx, 'looks', 1);
  return request;
}

/** The job has none of them left for something. The next chain does it. */
function lack(job, task) {
  job.more = job.more || !task.idle;
  job.lacks = true;
}

/** Rows for one request each: their node ids have to fit into its address. Many issues may link to the same frame. */
function groups(rows) {
  const list = [];
  const place = Object.create(null);
  let length = MAX_IDS_LENGTH;
  rows.forEach((one) => {
    const { node } = one.item;
    if (place[node] === undefined) {
      length += node.length + 1;
      if (length > MAX_IDS_LENGTH) {
        list.push([]);
        length = node.length + 1;
      }
      place[node] = list.length - 1;
    }
    list[place[node]].push(one);
  });
  return list;
}

const rowsOf = (some) => some.map((one) => one.row);
const nodesOf = (some) => unique(some.map((one) => one.item.node));

/** Is there no picture that shows the last change? One of the future is from a time when the clock of the server was wrong. */
const isPictureOld = (item, now, longest) => !item.thumbAt || item.at > item.thumbAt || now - item.thumbAt > longest || item.thumbAt > Math.max(now, item.at);

const isInWork = (item, now) => !!item.thumb && now - item.at < REST_MS && now - item.thumbAt < WORK_MS;

/** isRule: people who ask for a check want to see the last change. */
const needsPicture = (item, now, isRule) => !!item.node && item.checked > 0 && !item.err && !isBefore(item.thumbWait, DAY_MS) &&
  isPictureOld(item, now, THUMB_MAX_AGE_MS) && !(isRule && isInWork(item, now));

/**
 * Frames for one request for pictures: of about the same width, because it has only one scale, and not more than Figma can draw together.
 * The one that has waited longest decides, so that a frame which people edit all day keeps nobody waiting.
 */
function pictureGroup(some, now, isRule) {
  const most = (item) => item.thumbMax || MAX_PICTURES;
  const due = some.filter(({ item }) => needsPicture(item, now, isRule)).sort((a, b) => a.item.thumbAt - b.item.thumbAt || most(b.item) - most(a.item) || b.item.w - a.item.w);
  if (!due.length) return due;
  const first = due[0].item;
  const widest = due.reduce((max, { item }) => (first.w && item.w > first.w * 3 ? max : Math.max(max, item.w)), 0);
  const ids = [];
  let length = 0;
  return due.filter(({ item }) => {
    const { node, w } = item;
    // frames that Figma can draw only with fewer others have their own request
    if (most(item) < most(first) || (w && (w > widest || w * 3 < widest))) return false;
    if (ids.indexOf(node) >= 0) return true;
    if (ids.length >= most(first) || length + node.length > MAX_IDS_LENGTH) return false;
    length += node.length + 1;
    ids.push(node);
    return true;
  });
}

const isOften = (item, now) => now - item.toldAt < DAY_MS && item.told >= MAX_NEWS;

function countNews(item, now) {
  if (now - item.toldAt >= DAY_MS) Object.assign(item, { told: 0, toldAt: now });
  item.told += 1;
}

function apply(ctx, job, rows, meta, root) {
  const now = Date.now();
  change(ctx, job, rows, (item, issue, store) => {
    const found = item.node && root ? core.findNode(root, item.node, { modified: '', status: '' }) : undefined;
    if (found && item.err) item.deep = 0;
    const result = core.applyFigma(item, meta, found, now);
    item.second = meta.second;
    if (!item.node && meta.picture && isPictureOld(item, now, FILE_THUMB_MAX_AGE_MS)) {
      item.thumb = meta.picture;
      item.thumbAt = Math.max(now, item.at);
    }
    Object.keys(result).filter((type) => result[type]).forEach((type) => {
      const isStatus = type === 'ready' || type === 'completed';
      const isTold = automation.record(issue, store, type, item.id, isStatus && isOften(item, now) ? { often: true } : null);
      if (isStatus && isTold) countNews(item, now);
    });
  });
}

const TASKS = {
  /**
   * { key, rows, deep, looked, due, before, news, isLate, second, refused }: is the file new? due: it is checked because the last time was before
   * this one. before: its frames are looked at again if the last look was before this time, and news: because of a new version only if it was
   * before this one. deep: there are frames. looked: when somebody has looked at all of them. isLate: the file was checked, but its frames
   * could not be looked at. refused: why the other account could not open it.
   */
  meta: {
    ask: (ctx, job, task) => {
      const check = checks.read(projectOf(ctx))[task.key] || {};
      const isForFrames = task.deep && !(Math.max(check.n || 0, task.looked || 0) > task.before);
      if (job.files <= 0 && (check.c === 1 || task.isLate || (isForFrames && !(job.rule && (task.looked || task.isGone))))) {
        // the answer would be of no use: this chain cannot look at the frames anymore, or ask for the pictures that the file waits for. But the
        // rule looks whether somebody has changed a file that it knows already, and whether a file is there again
        lack(job, task);
        return null;
      }
      if (task.second === undefined) task.second = isSecond(ctx, task.rows);
      if (!check.r || !checks.isWaiting(check)) return api.from(api.requests.meta(task.key), task.second);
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
        if (api.hasSecond(ctx) && !task.refused) {
          job.todo.unshift(Object.assign({}, task, { second: !task.second, refused: error.figma }));
          return;
        }
        // "no access" is the better reason: there is a file
        const code = task.refused === 'forbidden' ? 'forbidden' : error.figma;
        change(ctx, job, task.rows, (item) => {
          core.setError(item, code, now);
          // it is about the file, and nobody has looked for the frame
          item.nodeAt = 0;
        });
        // no new version waits for somebody who looks at it
        checked(ctx, job, task.key, { c: now, v: (checks.read(projectOf(ctx))[task.key] || {}).v || '?' });
        return;
      }
      const { file } = answer;
      const meta = {
        name: String(file.name || ''), version: String(file.version || ''), at: file.last_touched_at || '', picture: String(file.thumbnail_url || ''),
        by: file.last_touched_by && file.last_touched_by.handle ? String(file.last_touched_by.handle) : '', second: task.second ? 1 : 0
      };
      const check = checks.read(projectOf(ctx))[task.key] || {};
      // there may be no step left for the frames, and then the next round begins with the right account
      if (task.refused && job.look === true) change(ctx, job, task.rows, (item) => { item.second = meta.second; });
      const all = itemsOf(ctx, task.rows);
      // always in the same order, because one run may not be enough for all of them. YouTrack finds the issues in any order
      const frames = all.filter(({ item }) => item.node).sort((a, b) => (a.item.node < b.item.node ? -1 : a.item.node > b.item.node ? 1 : 0));
      const changed = Math.min(Date.parse(meta.at) || 0, now);
      const end = { t: 'end', key: task.key, rows: task.rows, version: meta.version, changed: changed, look: true, due: task.due, idle: task.idle };
      // a frame that was gone is still gone while the file has the same version
      const isLost = (item) => item.err === 'notFound' && item.nodeAt > 0 && check.v === meta.version && !!check.n;
      // marking a frame as ready for development may leave the version alone, so frames are looked at from time to time
      const isOld = (item) => {
        const last = Math.max(item.nodeAt, check.n || 0);
        // or the clock of the server was wrong
        return last <= (job.rule && isLost(item) ? now - GONE_AGE_MS : task.before) || last > now;
      };
      const isNew = frames.some(({ item }) => !item.nodeAt);
      const mayBeBack = frames.some(({ item }) => !!item.err && !isLost(item));
      const hasChanged = frames.some(({ item }) => item.version !== meta.version) && check.v !== meta.version;
      // the rule has more turns for a project in which somebody works on a file, also when it was not the rule that has found it out
      if (!job.rule && check.c && changed > (check.m || 0)) checks.write(projectOf(ctx), task.key, { m: changed });
      paces.wake(ctx, projectOf(ctx), changed);
      const there = frames.filter(({ item }) => !job.rule || !isLost(item));
      const asked = there.length ? there : frames;
      const part = { t: 'nodes', key: task.key, meta: meta, since: meta.version, due: task.due, idle: task.idle, isNews: isNew || hasChanged, isBack: task.isGone };
      end.isNews = part.isNews;
      const parts = [0, 1, 2].reduce((list, deep) => list.concat(groups(asked.filter(({ item }) => Math.min(item.deep, 2) === deep))
        .map((some) => Object.assign({}, part, { rows: rowsOf(some), ids: nodesOf(some), deep: deep }))), []);
      // looks and pictures need limited requests. When a run has not enough for both, they take turns. Who has opened the issue wants the status
      const isPictureDue = frames.some(({ item }) => needsPicture(item, now, job.rule));
      const isForPictures = job.look !== true && job.files <= parts.length && !(check.i > (check.n || 0)) && isPictureDue;
      // somebody works on the file, and Figma does not allow a look at every new version
      const isNews = hasChanged && !(job.rule && check.n > task.news && check.n <= now);
      const mustLook = mayBeBack || isNews || frames.some(({ item }) => isOld(item));
      // the next chain looks at the frames. Until then people see at least what the file itself says
      const isLacking = job.rule && job.files <= 0 && mustLook;
      if (isLacking && !isNew) lack(job, task);
      if (!isNew && (isForPictures || !mustLook || isLacking)) {
        apply(ctx, job, rowsOf(all.filter(({ item }) => !item.node || !(item.err || hasChanged))), meta);
        queue(job, [Object.assign(end, { look: false, version: hasChanged ? '' : meta.version })]);
        return;
      }
      apply(ctx, job, rowsOf(all.filter(({ item }) => !item.node)), meta);
      const first = job.rule && check.p ? parts.findIndex((part) => part.ids.indexOf(check.p) >= 0) : 0;
      if (first > 0) {
        // the frames before them were looked at in the version of that time, so there is news as long as it is not the one of today
        parts.forEach((one) => { one.since = check.o || ''; });
        end.version = check.o || '';
      }
      queue(job, parts.slice(Math.max(first, 0)).concat(end));
    }
  },

  /**
   * { key, rows, ids, deep, meta, since, due, idle }: name, status and last change of frames. The answer has no children, so a frame inside
   * another linked frame is missing in it. It moves on to another request, and in the end to one that names every frame. since: the version
   * of the file when the rule began to look at its frames.
   */
  nodes: {
    ask: (ctx, job, task) => {
      const check = checks.read(projectOf(ctx))[task.key] || {};
      task.isPlain = task.deep > 1 || check.x > Date.now();
      const request = take(ctx, job, api.from(task.isPlain ? api.requests.children(task.key, task.ids) : api.requests.nodes(task.key, task.ids), task.meta.second), task.isNews);
      if (request) job.seen = task.key;
      // the file has no new version, and that is enough for somebody who has only opened the issue
      else if (job.look === true && !task.isNews) apply(ctx, job, rowsOf(itemsOf(ctx, task.rows).filter(({ item }) => !item.err)), task.meta);
      else {
        // whoever comes next, the rule or somebody who opens an issue, looks at these frames before others
        if (check.c && (!job.rule || task.isBack)) checks.write(projectOf(ctx), task.key, { c: Date.now(), v: '' });
        stopAt(ctx, job, task);
      }
      return request;
    },
    done: (ctx, job, task, answer, error) => {
      if (error && error.code === 400 && !task.isPlain) {
        // two of the parameters are not in Figma's documentation; without them the time of the last change is the one of the file
        job.problem = null;
        checks.write(projectOf(ctx), task.key, { x: Date.now() + DAY_MS });
        job.todo.unshift(task);
        return;
      }
      if (error && !aboutDesign(error)) {
        job.bad = task.key;
        putOff(ctx, job, task.key, error);
        // its other frames would be late, too, and that looks as if nobody answered for Figma
        if (error.late) job.todo = job.todo.filter((other) => other.key !== task.key);
        // the name is better than nothing. Not more: a design counts as checked only when its status is known
        change(ctx, job, task.rows, (item) => { if (!item.checked) item.file = core.clean(task.meta.name, 300) || item.file; });
        return;
      }
      job.problem = null;
      let root = (!error && answer.document) || {};
      if (!error && task.isPlain) root = { children: Object.keys(answer.nodes).map((id) => answer.nodes[id] && answer.nodes[id].document).filter(Boolean) };
      const isThere = ({ item }) => !!core.findNode(root, item.node, { modified: '', status: '' });
      const all = itemsOf(ctx, task.rows);
      const there = all.filter(isThere);
      const missing = error || task.isPlain || !there.length ? [] : all.filter((one) => !isThere(one));
      apply(ctx, job, rowsOf(all.filter((one) => missing.indexOf(one) < 0)), task.meta, root);
      if (!missing.length) return;
      change(ctx, job, rowsOf(missing), (item) => { item.deep = task.deep + 1; });
      const others = job.todo.filter((other) => other.t === 'nodes' && other.key === task.key).length;
      job.todo.splice(others, 0, Object.assign({}, task, { rows: rowsOf(missing), ids: nodesOf(missing), deep: task.deep + 1 }));
    }
  },

  /**
   * { key, rows, version, changed, look, due, idle }: no request. Notes the check, and asks for what the designs of the file still need. mayAsk:
   * false when this run has no request left. changed: when somebody has changed the file last.
   */
  end: {
    isFree: true,
    ask: (ctx, job, task, mayAsk) => {
      if (job.bad === task.key) return null;
      const now = Date.now();
      const all = itemsOf(ctx, task.rows);
      // what was gone is still gone while the file has the same version, so the panel does not ask again
      if (job.look === true) change(ctx, job, rowsOf(all.filter(({ item }) => item.err)), (item) => { item.checked = now; });
      const images = { t: 'images', key: task.key, rows: task.rows, due: task.due, idle: task.idle, isNews: task.isNews };
      const more = all.some(({ item }) => needsPicture(item, now, job.rule)) ? [images] : [];
      // the next run begins with this file then. The files have their turns always in the same order, so it would be the last one again and again.
      // But when it was the first one already, and somebody works on it all the time, the others would wait for ever
      const isFirst = (checks.read(projectOf(ctx))[task.key] || {}).c === 1;
      const mustWait = more.length > 0 && !mayAsk && !isFirst;
      checked(ctx, job, task.key, Object.assign({ c: mustWait ? 1 : now, v: task.version, m: task.changed, f: 0 }, task.look ? { n: now, p: '' } : null));
      if (on(ctx, 'backlinks') && all.some(({ issue }) => !hasAddress(issue.url))) log('no Dev resources, because the base URL of YouTrack is not set');
      const needs = all.map(({ issue, item, row }) => ({ t: entryNeed(ctx, issue, item), rows: [row] })).filter((need) => need.t);
      // the task itself goes when `ask` returns nothing. The entries come behind the other files: there are many after the setting was switched on
      job.todo.shift();
      queue(job, more);
      job.todo = [task].concat(job.todo, needs);
      return null;
    }
  },

  /** { key, rows, due, idle, isNext }: previews of frames, as many as there are requests for. isNext: the job has asked for some of the file. */
  images: {
    ask: (ctx, job, task) => {
      const group = pictureGroup(itemsOf(ctx, task.rows), Date.now(), job.rule);
      if (!group.length) return null;
      const widest = group.reduce((max, { item }) => Math.max(max, item.w), 0);
      const scale = widest ? Math.min(Math.max(THUMB_WIDTH / widest, 0.05), 2) : 0.5;
      Object.assign(task, { shown: rowsOf(group), ids: nodesOf(group) });
      const request = take(ctx, job, api.from(api.requests.images(task.key, task.ids, Math.round(scale * 100) / 100), group[0].item.second), task.isNews);
      if (!request && task.isNext) waitForPictures(ctx, job, task);
      else if (!request) {
        // the next run begins with this file
        checked(ctx, job, task.key, { c: 1 });
        job.more = true;
      }
      return request;
    },
    done: (ctx, job, task, answer, error) => {
      const now = Date.now();
      checked(ctx, job, task.key, { i: now });
      if (error && (error.own || error.figma === 'token')) {
        putOff(ctx, job, task.key, error);
        return;
      }
      // nobody has answered, so it is not about these frames
      if (error && error.silent && !error.late) return;
      // names and statuses are worth keeping without a new picture
      job.problem = null;
      change(ctx, job, task.shown, (item) => {
        // Figma cannot draw hidden or empty frames. The picture of the file would show more than was linked
        if (!error) Object.assign(item, { thumb: String(answer.images[item.node] || ''), thumbAt: Math.max(now, item.at), thumbMax: 0, thumbWait: 0 });
        // one frame that Figma does not draw must not cost the others their pictures, so there are fewer in the next request
        else if (task.ids.length > 1) item.thumbMax = Math.ceil(task.ids.length / 2);
        else if (error.code === 400) Object.assign(item, { thumb: '', thumbAt: Math.max(now, item.at), thumbMax: 0 });
        // alone, too: once with the next run, and then only from time to time
        else Object.assign(item, { thumbMax: 1, thumbWait: now + (item.thumbMax === 1 ? 6 * HOUR_MS : MINUTE_MS) });
      });
      queue(job, [{ t: 'images', key: task.key, rows: task.rows, due: task.due, idle: task.idle, isNews: task.isNews, isNext: true }]);
    }
  },

  /** { rows: [row] }: adds the issue to the Dev resources of a design, or changes the entry. */
  dev: {
    ask: (ctx, job, task) => {
      const one = itemsOf(ctx, task.rows)[0];
      const entry = one && backlink(one.issue, one.item);
      if (!entry) return null;
      const { main, node, second } = one.item;
      const dev = entryOf(one.item);
      Object.assign(task, { main: main, node: node, dev: dev, about: entry.about, second: second });
      return api.from(dev ? api.requests.changeDevResource(dev, entry.name, entry.url) : api.requests.addDevResource(main, node || ROOT_NODE, entry.name, entry.url), second);
    },
    done: (ctx, job, task, answer, error) => {
      job.problem = null;
      const created = !error && answer.links_created && answer.links_created[0];
      const made = created ? String(created.id) : '';
      // without an answer nobody knows whether Figma has made the entry, so the app has to look for it, see adopt
      const unknown = !!error && isOpen(error) && !task.dev ? 'exists' : '';
      if ((made || unknown) && !itemsOf(ctx, task.rows).length) {
        abandon(ctx, job, task, made || unknown);
        return;
      }
      change(ctx, job, task.rows, (item, issue, store) => {
        // while Figma answered, another check has made the entry, or somebody has removed the design and linked it again
        if (entryOf(item) !== task.dev && entryOf(item) !== made) {
          if (!made) return;
          const old = leave(store, item);
          if (old) job.todo.unshift(dropOf(issue.id, old));
        }
        // the entry stays as it was, maybe with a summary that must not be there anymore, so it is tried again
        const wait = (until) => {
          Object.assign(item, { devWait: until, devNot: task.about });
          paces.wish(issue.project, until);
        };
        const isAgain = item.devWait > 0 && item.devNot === task.about;
        if (error) {
          log('no Dev resource for ' + issue.id, error);
          if (unknown && !item.dev) Object.assign(item, { dev: unknown, devFor: task.about });
          // nor which name an entry has now. It may be the one with the summary, and in the meantime the issue is restricted
          if (isOpen(error) && task.dev) item.devFor = '';
          if (isPassing(error)) wait(later(error, isAgain));
          else if (!item.dev) item.dev = 'failed';
          else {
            wait(later(error, isAgain));
            if (error.figma === 'notFound') job.todo.unshift({ t: 'look', rows: task.rows, gone: task.about });
          }
          return;
        }
        const problem = answer.errors && answer.errors[0] ? String(answer.errors[0].error) : '';
        if (task.dev) {
          if (problem) log('the Dev resource of ' + issue.id + ' was not changed', problem);
          if (/already|duplicate/i.test(problem)) {
            // the issue has a new address, and the design has an entry with it already. The old one has to go
            const left = leave(store, item);
            if (left) job.todo.unshift(dropOf(issue.id, left));
            return;
          }
          if (problem) {
            wait(later({}));
            // somebody has deleted it in Figma, or the account of the app cannot open the file at the moment
            if (/not.?found|exist/i.test(problem)) job.todo.unshift({ t: 'look', rows: task.rows, gone: task.about });
            return;
          }
        } else {
          item.dev = made || (/already|exist|duplicate/i.test(problem) ? 'exists' : 'failed');
          if (item.dev === 'failed') log('no Dev resource for ' + issue.id, problem);
          if (item.dev === 'exists') job.todo.unshift({ t: 'adopt', rows: task.rows, isSure: !task.again && /already|duplicate/i.test(problem) });
        }
        item.devFor = task.about;
        item.devWait = 0;
      });
    }
  },

  /**
   * { rows: [row] }: Figma has an entry for this issue already, from an earlier installation or a request without an answer.
   * The app takes it over if it carries the name that the app gives. An entry that a person made stays as it is. Until Figma
   * has answered, the app asks again and again: the old entry may show a summary that must not be there. isSure: Figma has just said so.
   */
  adopt: {
    ask: (ctx, job, task) => {
      const one = itemsOf(ctx, task.rows)[0];
      return one && one.item.dev === 'exists' ? entriesOf(one.item) : null;
    },
    done: (ctx, job, task, answer, error) => {
      job.problem = null;
      change(ctx, job, task.rows, (item, issue, store) => {
        // another check knows more, see renew
        if (item.dev !== 'exists') return;
        if (error) {
          Object.assign(item, { devWait: later(error, item.devWait > 0 && item.devNot === item.devFor), devNot: item.devFor });
          return;
        }
        const there = entriesAt(answer, item.node);
        const mine = there.filter((r) => isOurs(r, item.devFor))[0];
        // the request without an answer has not made it, or it was the old entry and has gone since. So the app makes it now, but only once
        const isNone = (task.isSure || item.devNot === item.devFor) && !there.some((r) => r.url === issue.url);
        if (mine) {
          // it may be on the list of those that have to go, from the time before the design was linked again
          store.left = store.left.filter((entry) => entry.main !== item.main ||
            !(entry.dev === String(mine.id) || (entry.dev === 'exists' && entry.node === item.node && isOurs(mine, entry.devFor))));
          item.devFor = mine.url + ' ' + mine.name;
        }
        Object.assign(item, { dev: mine ? String(mine.id) : isNone ? '' : 'other', devNot: '' });
        // an old summary goes at once
        if (backlink(issue, item)) job.todo.unshift({ t: 'dev', rows: task.rows, again: isNone });
      });
    }
  },

  /** { rows: [row] }: somebody links from Figma again. Is the entry still there? */
  look: {
    ask: (ctx, job, task) => {
      const one = itemsOf(ctx, task.rows)[0];
      if (!one || !on(ctx, 'backlinks')) return null;
      if (one.item.dev !== 'exists') return entriesOf(one.item);
      // the task itself goes when `ask` returns nothing
      job.todo.splice(1, 0, { t: 'adopt', rows: task.rows });
      return null;
    },
    done: (ctx, job, task, answer, error) => {
      job.problem = null;
      if (error) return;
      change(ctx, job, task.rows, (item, issue) => {
        if (entriesAt(answer, item.node).some((r) => r.id === item.dev || r.url === issue.url)) return;
        // an entry that somebody deleted in Figma stays deleted
        if (task.gone) {
          Object.assign(item, { devFor: task.gone, devWait: 0 });
          return;
        }
        item.dev = '';
        job.todo.unshift({ t: 'dev', rows: task.rows });
      });
    }
  },

  /** { rows: [row] }: no request. The setting was switched off, so the entry has to go. */
  retire: {
    isFree: true,
    ask: (ctx, job, task) => {
      change(ctx, job, task.rows, (item, issue, store) => {
        const left = leave(store, item);
        if (left) job.todo.splice(1, 0, dropOf(issue.id, left));
      });
      return null;
    }
  },

  /**
   * { issue, main, node, dev, id, look }: deletes an entry of store.left, or one of the project when the issue is gone and `issue` is
   * empty. look: asks for the list of entries first, because Figma has not told the id, or because it cannot find the entry. That may
   * only mean that the account of the app cannot open the file at the moment.
   */
  drop: {
    ask: (ctx, job, task) => {
      const entry = leftOf(ctx, task.issue).find(task);
      if (!entry) return null;
      task.look = task.look || (!task.id && entry.dev === 'exists');
      return task.look ? entriesOf(entry) : api.from(api.requests.removeDevResource(entry.main, task.id || entry.dev), entry.second);
    },
    done: (ctx, job, task, answer, error) => {
      const left = leftOf(ctx, task.issue);
      const entry = left.find(task);
      job.problem = null;
      if (!error && !task.look) renew(ctx, job, task);
      if (!entry) return;
      // somebody may have linked the design again, and then it has a new entry
      const used = left.used();
      const mine = !error && task.look && entriesAt(answer, entry.node)
        .filter((r) => used.indexOf(String(r.id)) < 0 && (entry.dev === 'exists' ? isOurs(r, entry.devFor) : String(r.id) === entry.dev))[0];
      const isGone = !!error && error.figma === 'notFound';
      if ((mine && !task.id) || (isGone && !task.look)) {
        job.todo.unshift(Object.assign({}, task, { id: mine ? String(mine.id) : task.id || entry.dev, look: !mine }));
        return;
      }
      const isDone = (!error && !mine) || Date.now() - entry.at > 30 * DAY_MS;
      if (!isDone) log('a Dev resource of ' + (task.issue || 'a deleted issue') + ' is still in Figma', error);
      const until = isDone ? 0 : later(error || {}, entry.wait > 0);
      if (until) paces.wish(projectOf(ctx), until);
      left.settle(entry, until, isGone);
    }
  }
};

// ------------------------------------------------------------------ Dev resources

/** YouTrack Server without a base URL calls itself localhost. Such an address helps nobody in Figma. */
const hasAddress = (url) => /^https?:\/\/(?!localhost\b|127\.)/i.test(String(url || ''));

/** The ID of the entry that belongs to a design, or ''. */
const entryOf = (item) => (['failed', 'exists', 'other'].indexOf(item.dev) < 0 ? item.dev : '');

/** Asks for the Dev resources at the node of a design, or of an entry that has to go. */
const entriesOf = (one) => api.from(api.requests.devResources(one.main, one.node || ROOT_NODE), one.second);

/** The Dev resources of one node. The same issue may be linked to other nodes of the file, too. */
const entriesAt = (answer, node) => answer.dev_resources.filter((r) => !r.node_id || r.node_id === (node || ROOT_NODE));

/** Entries of the app are called "[ID]" or "[ID] summary". devFor: the address and the name when the app sent them; the issue may have moved since. */
function isOurs(resource, devFor) {
  const known = /^(\S+) (\[[^\]]+\])/.exec(devFor || '');
  return !!known && resource.url === known[1] && String(resource.name || '').indexOf(known[2]) === 0;
}

/** Nobody knows what Figma has done with the request. */
const isOpen = (error) => error.figma === 'network' || error.code >= 500;

/** The trouble is not about this entry and may soon be over. */
const isPassing = (error) => isOpen(error) || ['rate', 'token'].indexOf(error.figma) >= 0;

/**
 * When the app asks for an entry again. What people must not read anymore may still stand there, so it does not wait long while nobody
 * answers for Figma, nor after a first request without an answer.
 */
const later = (error, isAgain) => Date.now() + (error.isOut || (isOpen(error) && !isAgain) ? DOUBT_MS : isPassing(error) ? HOUR_MS / 2 : 6 * HOUR_MS);

const mustWait = (item, about) => isBefore(item.devWait, DAY_MS) && item.devNot === about;

/** What the entries of an issue say. Everybody who can open the file sees it, so restricted issues appear without their summary. */
function entryFor(issue) {
  const { url } = issue;
  const name = core.cut('[' + issue.id + ']' + (isRestricted(issue) ? '' : ' ' + String(issue.summary || '')), 250);
  return { name: name, url: url, about: url + ' ' + name };
}

/**
 * The entry that the design should have, or null when there is nothing to do. It changes with the summary, the ID and the
 * address of the issue. entry: see entryFor, if it is known.
 */
function backlink(issue, item, entry) {
  // the entry of a branch is in the main file, and there it stays when the branch is gone
  if (item.dev === 'failed' || !item.checked || (item.err && (item.key === item.main || !entryOf(item)))) return null;
  const wanted = entry || entryFor(issue);
  return (item.dev && item.devFor === wanted.about) || mustWait(item, wanted.about) || !hasAddress(wanted.url) ? null : wanted;
}

/** The task for the entry of a design, or ''. adopt: Figma has an entry already, and nobody has seen yet whose it is. */
function entryNeed(ctx, issue, item, entry) {
  if (!on(ctx, 'backlinks')) return item.dev && item.dev !== 'failed' ? 'retire' : '';
  if (item.dev === 'exists' && !item.err) return mustWait(item, item.devFor) ? '' : 'adopt';
  return backlink(issue, item, entry) ? 'dev' : '';
}

/**
 * Tasks for the entries of an issue that are missing or have to change. They do not wait for the next check of the file: an entry may show
 * a summary that not everybody can see anymore, and files of resolved issues are checked only once a day. The rule asks for them in all
 * issues, and each value of an issue takes YouTrack some time, so none is read for every design.
 */
function entries(ctx, issue, store) {
  const entry = store.items.length && on(ctx, 'backlinks') ? entryFor(issue) : null;
  // a design that was linked again may take over its old entry, see adopt
  const isWanted = (entry) => store.items.some((item) => item.dev === 'exists' && item.main === entry.main && item.node === entry.node);
  return store.left.filter((entry) => !isBefore(entry.wait, DAY_MS) && !isWanted(entry)).map((entry) => dropOf(issue.id, entry))
    .concat(store.items.map((item) => ({ t: item.dev === 'failed' ? '' : entryNeed(ctx, issue, item, entry), item: item })).filter((need) => need.t)
      .map((need) => ({ t: need.t, rows: [[issue.id, need.item.id]] })));
}

/** Two links to the same frame, for example to the design and to the prototype, share one entry. */
const isShared = (store, item) => store.items.some((other) => other !== item && other.main === item.main && other.node === item.node &&
  (other.dev === 'exists' || (!!entryOf(other) && (other.dev === item.dev || item.dev === 'exists'))));

/**
 * Puts the entry of a design on the list of those that have to go. Returns it, or null when no entry has to go. issue: given when the
 * design goes, too. Then Figma may have an entry that the app does not know: it is being made at this moment, or another check has written
 * over its ID.
 */
function leave(store, item, issue) {
  if (issue && !item.dev && !item.err) Object.assign(item, { dev: 'exists', devFor: issue.url + ' [' + issue.id + ']' });
  if (!item.dev || item.dev === 'failed') return null;
  const mayStay = item.dev === 'other' || isShared(store, item);
  // its name is needed only as long as the app does not know its ID
  const entry = { main: item.main, node: item.node, dev: item.dev, devFor: item.dev === 'exists' ? item.devFor : '', at: Date.now(), wait: 0, second: item.second };
  if (!mayStay) store.left = store.left.concat(entry).slice(-MAX_LEFT_OF_ISSUE);
  Object.assign(item, { dev: '', devFor: '', devWait: 0, devNot: '' });
  return mayStay ? null : entry;
}

const dropOf = (id, entry) => ({ t: 'drop', issue: id, main: entry.main, node: entry.node, dev: entry.dev, devFor: entry.devFor });

/** An entry is gone. If somebody has linked its design again at once, another check may have found it still there, and the design needs a new one. */
function renew(ctx, job, task) {
  const issue = task.issue ? findIssue(ctx, task.issue) : null;
  const had = (item) => item.main === task.main && item.node === task.node && (item.dev === 'exists' || item.dev === (task.id || task.dev));
  const rows = issue ? load(issue).items.filter(had).map((item) => [issue.id, item.id]) : [];
  change(ctx, job, rows, (item) => Object.assign(item, { dev: '', devFor: '', devWait: 0, devNot: '' }));
  rows.forEach((row) => job.todo.unshift({ t: 'dev', rows: [row] }));
}

/** While Figma made the entry, somebody has removed the design, or deleted the issue. */
function abandon(ctx, job, task, dev) {
  const entry = { main: task.main, node: task.node, dev: dev, devFor: task.about, at: Date.now(), wait: 0, second: task.second };
  const issue = findIssue(ctx, task.rows[0][0]);
  if (issue) {
    const store = load(issue);
    store.left = store.left.concat(entry);
    save(issue, store);
  } else keepLeft(projectOf(ctx), [entry]);
  job.todo.unshift(dropOf(issue ? issue.id : '', entry));
}

/** What it takes to find an entry again, see isOurs: the address and "[ID]". The summary of a deleted issue must not stay in the project. */
const signOf = (devFor) => (/^\S+ \[[^\]]+\]/.exec(devFor || '') || [''])[0];

const nameOf = (entry) => entry.main + ' ' + entry.dev + (entry.dev === 'exists' ? ' ' + entry.node + ' ' + signOf(entry.devFor) : '');

/**
 * Entries of deleted issues. fdLeft is the list, and fdLeftDone says about each what the scheduled rule has done: 0 when it is gone, or
 * the time of the next attempt. They are apart, so that nobody who deletes an issue at the same moment is undone.
 */
function leftIn(project) {
  const { list } = core.parse(project.extensionProperties.fdLeft);
  const done = core.parse(project.extensionProperties.fdLeftDone);
  return (Array.isArray(list) ? list : []).filter((entry) => entry && typeof entry.main === 'string' && typeof entry.dev === 'string' && done[nameOf(entry)] !== 0)
    .map((entry) => Object.assign({}, entry, { wait: done[nameOf(entry)] || 0 }));
}

function keepLeft(project, more) {
  const signs = more.map((entry) => Object.assign({}, entry, { devFor: signOf(entry.devFor) }));
  project.extensionProperties.fdLeft = JSON.stringify({ list: leftIn(project).concat(signs).slice(-MAX_LEFT) });
}

/** The tasks for them, which any issue of the project can do. */
const projectEntries = (project) => (isDown(project, 'entries') ? [] : leftIn(project)).filter((entry) => !isBefore(entry.wait, DAY_MS)).map((entry) => dropOf('', entry));

/** The list on which an entry is that has to go. id: of the issue, or '' when it is gone. */
function leftOf(ctx, id) {
  const project = projectOf(ctx);
  const issue = id ? findIssue(ctx, id) : null;
  const store = issue ? load(issue) : null;
  const list = store ? store.left : id ? [] : leftIn(project);
  return {
    find: (task) => list.filter((entry) => nameOf(entry) === nameOf(task) && !isBefore(entry.wait, DAY_MS))[0],
    // the IDs of the entries that have to stay
    used: () => (store ? store.items.map(entryOf).filter(Boolean) : []),
    // until: the time of the next attempt, 0 when the entry is gone. isShut: Figma does not show the file at the moment
    settle: (entry, until, isShut) => {
      if (store) {
        if (until) Object.assign(entry, { wait: until, shut: isShut ? 1 : 0 });
        else store.left = store.left.filter((other) => other !== entry);
        save(issue, store);
        return;
      }
      const before = core.parse(project.extensionProperties.fdLeftDone);
      const done = {};
      core.parse(project.extensionProperties.fdLeft).list.map(nameOf).forEach((name) => { if (before[name] !== undefined) done[name] = before[name]; });
      done[nameOf(entry)] = until;
      project.extensionProperties.fdLeftDone = JSON.stringify(done);
    }
  };
}

// ------------------------------------------------------------------ YouTrack

/**
 * Somebody has linked or removed a design, and the custom field has to follow. isNow: they see it at once, in an open issue. Otherwise the
 * automation writes the field within a minute, so that a workflow that refuses it does not refuse the comment with the link. After a
 * check the automation does it, too: the history must not name somebody who has only opened the issue. isCheck: the script goes on with
 * a check, so it must not write the list of people.
 */
function showStatus(ctx, issue, store, isNow, isCheck) {
  if (!field.isDue(ctx, issue, store)) return;
  if (isNow && !issue.isResolved) field.write(ctx, issue, store);
  else automation.recordStatus(store, !isCheck);
}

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

/** Adds the designs that a text links to. links: from parseUrl. quiet: it is not news for the automation. Returns the new items. */
function add(ctx, issue, store, links, by, source, quiet) {
  // the prototype of a frame that is linked, too, is not another design. "Add prototype as a comment" writes such a link
  const all = store.items.concat(links);
  const isExtra = (link) => link.kind === 'proto' && all.some((other) => other.kind !== 'proto' && other.key === link.key && other.node === link.node);
  const items = links.filter((link) => !isExtra(link)).map((link) => core.add(store, link, { now: Date.now(), source: source })).filter(Boolean);
  if (!quiet) items.forEach((item) => automation.record(issue, store, 'linked', item.id, { by: by }));
  if (items.length) showStatus(ctx, issue, store);
  return items;
}

/** Adds the designs that `unstored` finds. Nothing happens to an old issue because somebody opens it, so its designs are no news. */
function adoptLinks(ctx, issue, store) {
  const links = unstored(ctx, issue);
  return links.length ? add(ctx, issue, store, links, issue.reporter.login, 'text', Date.now() - issue.created > DAY_MS) : [];
}

/** One task for each file. */
function files(issue, items) {
  return unique(items.map((item) => item.key)).map((key) => ({
    t: 'meta', key: key, rows: items.filter((item) => item.key === key).map((item) => [issue.id, item.id])
  }));
}

const asyncFunctions = { [ON_ANSWER.name]: ON_ANSWER.run };

module.exports = {
  asyncFunctions: asyncFunctions,
  start: start,
  entries: entries,
  projectEntries: projectEntries,
  keepLeft: keepLeft,
  leave: leave,
  dropOf: dropOf,
  add: add,
  adoptLinks: adoptLinks,
  files: files,
  needsPicture: needsPicture,
  MAX_IDS_LENGTH: MAX_IDS_LENGTH,
  unstored: unstored,
  showStatus: showStatus
};
