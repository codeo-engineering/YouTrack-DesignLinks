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
 * Keeps designs up to date while nobody looks at them. Figma's webhooks cannot be used for this: YouTrack accepts requests to
 * an app only from signed-in users, and Figma cannot sign in.
 *
 * The rule runs every minute, but every project has only one of five minutes, see isTurn in figma-api.js, and the next ones as long as there
 * is something left to do. In such a round every file is checked once, and files of resolved issues once a day. When there is room for it, the
 * project has more turns, see paces.js. The rule itself only writes what is due in some issues. Then it starts a chain of requests for the
 * project, or up to five when there is much to do, see turns.js. A chain takes the files that have waited longest, and files that nobody has
 * checked yet in turns with them, so that neither keeps the other waiting. It asks once for each file, and gives the result to all issues of
 * the project that link to it.
 */
const entities = require('@jetbrains/youtrack-scripting-api/entities');
const search = require('@jetbrains/youtrack-scripting-api/search');
const api = require('./figma-api');
const automation = require('./automation');
const checks = require('./checks');
const { isDown, isIncomplete, isMarked, isRestricted, issueOf, load, mark, save, unique } = require('./common');
const sync = require('./design-sync');
const field = require('./status-field');
const paces = require('./paces');
const turns = require('./turns');
const web = require('./web');

// in one run the rule writes in so many issues of a project, and its chain gets so many tasks. It has nine requests
const MAX_HOMES = 8;
const MAX_TASKS = 12;
// and so many of them are worth another chain
const MANY_TASKS = 4;
// of these for files that do not exist, and for files of resolved issues as long as there are others
const MAX_FAILED = 2;
const MAX_RESOLVED = 2;
const MAX_RESOLVED_ALONE = 8;
// for files that need one of the requests that Figma limits most, as long as there are others
const MAX_WAITING = 6;
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const RESOLVED_AGE_MS = 24 * HOUR_MS;
const NOTHING = 'created: 1970-01-01 .. 1970-01-02';
const BEGIN = { name: 'beginCheck', run: (ctx) => begin(ctx) };

const issuesWith = (project, properties) => search.search(project, { query: '', extensionPropertiesQuery: properties });

/**
 * The issues without a design. YouTrack keeps what a search has found, so an issue in which somebody has linked a design at the moment when
 * this rule took the mark away may be missing in all searches for the mark. Its second property tells, see mark in common.js.
 */
function unmarked(project) {
  const found = {};
  [{ fdLinked: 'no' }, { fdNotLinked: 'yes' }].forEach((properties) => issuesWith(project, properties).forEach((issue) => { found[issue.id] = issue; }));
  return Object.keys(found).map((id) => found[id]);
}

/** Once an hour, in the first round. When the project does not have its turn then, because others are before it, in its first turn after that. */
const isTimeForMarks = (project, now) => (now % HOUR_MS < api.ROUND_MS && api.isTurn(project)) || turns.isNewHour(project, turns.CHECK, now);

/** The last design is gone, and so is its Dev resource. */
const isEmpty = (store) => !store.items.length && !store.left.length;

/** And the custom field shows nothing anymore. A workflow may allow that only when the issue is open again. */
const isOver = (issue, store) => isEmpty(store) && !store.events.length && !field.isClosed(issue);

/** The automation took its mark away at the moment when something happened. */
const isForgotten = (issue, store) => store.events.length > 0 && !isMarked(issue, 'fdEvents');

/** One from each list in turns. */
function inTurns(some, others) {
  const all = [];
  for (let i = 0; i < Math.max(some.length, others.length); i++) all.push(some[i], others[i]);
  return all.filter(Boolean);
}

/** How many requests it takes to look at all frames of a file. Those that lie in each other need more than one, see nodes in design-sync.js. */
function looksFor(file) {
  const lengths = [0, 0, 0];
  Object.keys(file.nodes).forEach((node) => { lengths[file.nodes[node]] += node.length + 1; });
  return lengths.reduce((sum, length) => sum + Math.ceil(length / sync.MAX_IDS_LENGTH), 0);
}

/** What the project tells, see PERIODS in paces.js. */
function countsOf(files) {
  const sum = (some) => some.reduce((all, file) => all + file.looks, 0);
  const hot = files.filter((file) => file.isHot);
  const near = files.filter((file) => file.isNear);
  return {
    files: files.length, looks: sum(files), projects: files.length ? 1 : 0, hot: hot.length, hotLooks: sum(hot), hotProjects: hot.length ? 1 : 0,
    near: near.length, nearProjects: near.length ? 1 : 0, busy: files.filter((file) => file.isBusy).length
  };
}

/** The files that are due, the most urgent first. isBegin: see plan. */
function checkFiles(ctx, project, known, now, isBegin) {
  const seen = checks.read(project);
  const all = Object.keys(known).map((key) => known[key]).filter((file) => {
    const check = seen[file.key] || {};
    // a file with so many frames that one run was not enough is not new anymore
    file.isNew = file.isNew && !check.p && !check.t;
    file.isPending = check.c === 1;
    file.last = Math.max(file.isNew ? 0 : check.c || file.last, check.t || 0);
    // the clock of the server was wrong
    if (file.last > now) file.last = 0;
    file.looks = looksFor(file);
    file.lastLook = Math.max(check.n || 0, file.looked);
    file.isUnseen = check.v === '' && file.looks > 0;
    // it is there again, and nobody has looked at its frames yet
    file.isBack = file.isGone && (file.isUnseen || file.isPending);
    file.isGone = file.isGone && !file.isBack;
    file.isAlive = file.isOpen && !file.isGone;
    file.isHot = file.isAlive && (file.isNew || paces.isHot(check.m));
    file.isNear = file.isHot && (file.isNew || paces.isNear(check.m));
    file.isBusy = file.isHot && paces.isBusy(check.m);
    return !checks.isWaiting(check);
  });
  if (isBegin) paces.tell(ctx, project, countsOf(all.filter((file) => file.isAlive)));
  const every = paces.every(ctx);
  const restMs = paces.restOf(ctx, all.filter((file) => file.isAlive).length);
  // a project does not have its turn at the same second of every minute
  const news = now - (every.news - 0.5) * MINUTE_MS;
  all.forEach((file) => {
    const aDayAgo = now - RESOLVED_AGE_MS;
    const minutes = file.isNear ? every.near : file.isHot ? every.hot : every.all;
    file.due = file.isAlive ? paces.dueSince(project, minutes, now) - (file.isHot ? 0 : restMs) : file.isOpen ? api.roundOf(project) : aDayAgo;
    file.before = file.isOpen ? paces.lookBefore(project, file.key, file.isHot ? every.hotLooks : every.looks, now) : aDayAgo;
    // the file was checked, but its frames still wait for a request
    file.isLate = file.last >= file.due && !file.isGone && file.looks > 0 && file.lastLook <= (file.isUnseen ? news : file.before);
    // whoever should be checked more often comes earlier: the others have time until their round is over. The longer they wait, the earlier they come.
    // Files that wait for their pictures come before all of them, and again whoever has waited longest
    file.delay = file.isPending ? 2 * now - file.lastLook :
      (now - (file.isUnseen ? Math.min(file.last, file.lastLook) : file.last)) / (file.isHot ? minutes : api.ROUND_MS / MINUTE_MS);
  });
  const due = all.filter((file) => file.last < file.due || file.isLate).sort((a, b) => b.delay - a.delay);
  const taskOf = (file, idle) => ({
    t: 'meta', key: file.key, rows: file.rows, deep: file.looks > 0, looked: file.looked, due: file.due, before: file.before, news: news, isLate: file.isLate,
    isGone: file.isGone, idle: idle
  });
  const some = (is, idle) => due.filter((file) => is(file)).map((file) => taskOf(file, idle));
  // there are only a few of Figma's most limited requests, so files that wait for one of them must not take all places from those that need none
  const first = [];
  const others = [];
  let waiting = 0;
  const alive = (is) => due.filter((file) => file.isAlive && is(file));
  const isFirst = (file) => file.isNew || file.isBack;
  // a file that somebody works on does not wait until all others of a large project have had their turn. Mostly a chain may send only one or two of
  // the most limited requests, and its first files get them. So now and then another group begins, by chance. Otherwise it would wait for as long as
  // there is something to do in the one before it
  const groups = [alive(isFirst), alive((file) => !isFirst(file) && file.isNear), alive((file) => !isFirst(file) && !file.isNear)];
  const chance = Math.random();
  const [lead] = groups.splice(chance < 1 / 2 ? 0 : chance < 3 / 4 ? 1 : 2, 1);
  inTurns(lead, inTurns(groups[0], groups[1])).forEach((file) => {
    const isWaiting = file.isNew || file.isLate || file.isPending;
    waiting += isWaiting ? 1 : 0;
    (isWaiting && waiting > MAX_WAITING ? others : first).push(taskOf(file));
  });
  const open = first.concat(others);
  // links to files that do not exist must not keep the others waiting, nor must resolved issues, which are due all at once. But one of them
  // has its turn each time, however many others there are
  const rest = inTurns(some((file) => !file.isOpen && !file.isGone, true).slice(0, open.length ? MAX_RESOLVED : MAX_RESOLVED_ALONE),
    some((file) => file.isGone, true).slice(0, MAX_FAILED));
  return open.slice(0, 1).concat(rest.slice(0, 1), open.slice(1), rest.slice(1));
}

/**
 * What there is to do now: { homes, todo, more, known }
 *   homes   IDs of issues in which the rule has something to write itself, and of some more if there is something to ask Figma: one for each chain
 *   todo    the first tasks for the chain, see design-sync.js. more: there are others
 *   known   all files by key
 * isBegin: a chain begins, so the homes do not matter anymore
 */
function plan(ctx, project, now, isBegin) {
  const known = Object.create(null);
  const homes = [];
  const incomplete = [];
  const changed = [];
  const gone = [];
  const some = [];
  // read once: for every issue, that would take longer than all the rest
  const mayAskForEntries = !isDown(project, 'entries');
  // people may never open an issue that was created with a link in its description
  if (!isBegin) search.search(project, 'created: {minus 1h} .. *').forEach((issue) => { if (sync.unstored(ctx, issue).length) homes.push(issue.id); });
  if (!isBegin && isTimeForMarks(project, now)) {
    unmarked(project).forEach((issue) => {
      if (!isEmpty(load(issue))) homes.push(issue.id);
      else if (isIncomplete(issue, 'fdLinked') || isIncomplete(issue, 'fdEvents')) incomplete.push(issue.id);
    });
  }
  issuesWith(project, { fdLinked: 'yes' }).forEach((issue) => {
    const store = load(issue);
    const { id } = issue;
    const isOpen = !issue.isResolved;
    if (some.length < turns.CHECK.chains) some.push(id);
    if (isOver(issue, store) || isForgotten(issue, store)) homes.push(id);
    else if (isIncomplete(issue, 'fdEvents')) incomplete.push(id);
    const entries = mayAskForEntries ? sync.entries(ctx, issue, store) : [];
    entries.filter((task) => task.t === 'drop').forEach((task) => gone.push(task));
    const others = entries.filter((task) => task.t !== 'drop');
    // the entry may show a summary that not everybody can see anymore
    if (others.length && isRestricted(issue)) changed.unshift.apply(changed, others);
    else changed.push.apply(changed, others);
    store.items.forEach((item) => {
      const file = known[item.key] || (known[item.key] = { key: item.key, rows: [], nodes: {}, looked: now, last: 0, isNew: false, isOpen: false, isGone: true });
      file.rows.push([id, item.id]);
      if (item.node) {
        file.nodes[item.node] = Math.min(item.deep, 2);
        file.looked = Math.min(file.looked, item.nodeAt);
      }
      // the oldest check counts: somebody who looks at one issue again and again must not keep the rule from the others
      file.last = file.last ? Math.min(file.last, item.checked) : item.checked;
      file.isNew = file.isNew || !item.checked;
      file.isOpen = file.isOpen || isOpen;
      file.isGone = file.isGone && !!item.err;
    });
  });
  const files = checkFiles(ctx, project, known, now, isBegin);
  // neither the entries of designs that are gone nor the files must wait until all of the others are done
  const aboutEntries = inTurns(changed, gone.concat(sync.projectEntries(project)));
  // a file finds out best whether Figma answers again
  const tasks = turns.silentSince(ctx, turns.FIGMA) ? inTurns(files, aboutEntries) : inTurns(aboutEntries, files);
  const many = Math.max(Math.ceil(tasks.filter((task) => !task.idle).length / MANY_TASKS), 1);
  const chains = tasks.length ? Math.min(many, web.WAITS && !isBegin ? turns.mostChains(ctx, turns.CHECK, paces.shareOf(ctx, project)) : many) : 0;
  if (chains && !some.length) {
    const first = search.search(project, 'sort by: created asc').first();
    if (first) some.push(first.id);
  }
  return {
    homes: unique(homes.concat(incomplete).slice(0, MAX_HOMES).concat(some.slice(0, chains))),
    todo: tasks.slice(0, MAX_TASKS), more: tasks.slice(MAX_TASKS).some((task) => !task.idle), known: known
  };
}

/** The rule for one issue: only what it can do without Figma. */
function run(ctx) {
  const issue = ctx.issue;
  if (web.WAITS) turns.sign(ctx, turns.CHECK);
  const store = load(issue);
  const changes = [sync.adoptLinks(ctx, issue, store).length > 0];
  if (isEmpty(store) && !field.isClosed(issue) && field.isDue(ctx, issue, store)) {
    automation.recordStatus(store);
    changes.push(true);
  }
  if (changes.some(Boolean)) save(issue, store);
  const isOff = isOver(issue, store);
  const { fdLinked } = issue.extensionProperties;
  // an issue that is only the home of the chain is left alone
  if (!isOff || fdLinked === 'yes' || isIncomplete(issue, 'fdLinked')) changes.push(mark(issue, 'fdLinked', !isOff));
  if (isForgotten(issue, store) || isIncomplete(issue, 'fdEvents')) changes.push(mark(issue, 'fdEvents', store.events.length > 0));
  // in the package for 2025.3 a script waits for Figma with all that it has changed, and others may change the same in the meantime: they
  // link a design, and the mark must not go. So the next run asks Figma
  if (web.WAITS && changes.some(Boolean)) turns.postpone(issue.project, turns.CHECK);
  else turns.start(ctx, turns.CHECK, BEGIN, paces.spareOf(ctx, issue.project), paces.shareOf(ctx, issue.project));
}

/** The first step of the chain. */
function begin(ctx) {
  const { project } = issueOf(ctx);
  turns.begin(ctx, turns.CHECK, project);
  paces.prepare(ctx, project);
  const work = plan(ctx, project, Date.now(), true);
  checks.forget(project, (key) => !!work.known[key]);
  sync.start(ctx, { rule: true, more: work.more, files: turns.share(ctx, project), todo: work.todo });
}

/** Has the project something to do in this minute? */
function isTurn(ctx) {
  const { project } = ctx;
  const state = turns.stateOf(project, turns.CHECK);
  if (state) return state === 'again';
  const isMinute = api.isTurn(project) || turns.isLate(ctx, turns.CHECK);
  return (isMinute && paces.isItsRound(ctx, project)) || paces.isAwaited(ctx, project) || paces.isExtra(ctx, project);
}

exports.rule = entities.Issue.onSchedule({
  title: 'Update linked Figma designs',
  cron: '0 * * * * ?',
  search: (ctx) => {
    const homes = isTurn(ctx) ? plan(ctx, ctx.project, Date.now()).homes : [];
    return homes.length ? 'issue id: ' + homes.join(', ') : NOTHING;
  },
  muteUpdateNotifications: false,
  modifyUpdatedProperties: false,
  action: run,
  asyncFunctions: Object.assign({ [BEGIN.name]: BEGIN.run }, sync.asyncFunctions),
  requirements: {}
});
